const BROKER_URL = "wss://bdf11503.ala.us-east-1.emqxsl.com:8084/mqtt";
const PING_MS = 2000;

const TOPIC = {
  cmd: "visco/cmd",
  tel: "visco/tel",
  resp: "visco/resp",
  estado: "visco/estado",
  control: "visco/control",
};

const NOMBRES = {
  estado: ["IDLE", "CALIBRATING", "READING COLOR", "MEASURING SAMPLE", "WASH / PUMP / TEMP", "DRYING", "STIRRING", "WAITING FOR OUTPUT"],
  pos: ["BASE", "MEASUREMENT", "WASH", "OUTPUT"],
  color: ["—", "RED", "BLUE"],
  target: ["—", "HIGH", "LOW"],
  output: ["—", "HIGH", "LOW", "WASTE"],
  plc: ["OK", "FAULT", "EMERGENCY STOP"],
  manual: ["IDLE", "READING COLOR", "LOWERING", "MEASURING TEMPERATURE", "MEASURING SAMPLE", "RAISING", "WASHING", "PUMPING", "BUZZER", "STOPPING MOTOR", "DRYING", "STOPPING FAN", "EMERGENCY STOP", "HOMING"],
};

const estado = { conectado: false, esp: "offline", control: "OFF", mode: null, auto: null, manual: null };
let client = null;
let pingTimer = null;

const $ = (id) => document.getElementById(id);

$("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  conectar($("user").value.trim(), $("pass").value);
});

$("logout").addEventListener("click", salir);


let heldButton = null;
let heldKey = null;
let renewTimer;
function releaseButton() {
  if (!heldButton) return;
  heldButton.classList.remove("held");
  heldButton = null;
  heldKey = null;
  clearInterval(renewTimer);

  actualizar();
}
function startButton(btn,key) {
  if (heldButton || btn.disabled || !client || !estado.conectado) return;
  heldButton=btn;
  heldKey=key;
  btn.classList.add("held");
  function sendStep() {
    if (!heldButton || !client || !estado.conectado || estado.mode !== "manual" ||
        estado.esp !== "online" || estado.control !== "ON") {
      releaseButton();
      return;
    }
    client.publish(TOPIC.cmd, btn.dataset.cmd, {qos: 0});
    if (!sendStep.logged) { agregarLog("> " + btn.dataset.cmd + " (held)"); sendStep.logged = true; }
  }
  renewTimer = setInterval(sendStep, 100);   // same rate as LabVIEW: the ESP stops 300 ms after the last letter
  sendStep();
  actualizar();
}
document.querySelectorAll("[data-cmd]").forEach(btn=>{
  if (!btn.hasAttribute("data-hold")) {
    btn.addEventListener("click",()=>enviar(btn.dataset.cmd));
    return;
  }
  btn.addEventListener("pointerdown",e=>{
    if (!e.isPrimary || e.button!==0 || btn.disabled || heldButton) return;
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    startButton(btn,e.pointerId);
  });
  for(const event of ["pointerup","pointercancel","lostpointercapture"]) btn.addEventListener(event,e=>{
    if(heldButton===btn && heldKey===e.pointerId) releaseButton();
  });
  btn.addEventListener("keydown",e=>{
    if(e.key===" " || e.key==="Enter"){e.preventDefault();if(!e.repeat) startButton(btn,e.key);}
  });
  btn.addEventListener("keyup",e=>{if(heldButton===btn && heldKey===e.key)releaseButton();});
  btn.addEventListener("blur",()=>{if(heldButton===btn)releaseButton();});
  btn.addEventListener("contextmenu",e=>e.preventDefault());
});
window.addEventListener("blur",releaseButton);
window.addEventListener("pagehide",releaseButton);
document.addEventListener("visibilitychange",()=>{if(document.hidden)releaseButton();});
function conectar(user, pass) {
  $("login-msg").textContent = "Connecting...";

  client = mqtt.connect(BROKER_URL, {
    username: user,
    password: pass,
    clientId: "web-" + Math.random().toString(16).slice(2, 10),
    queueQoSZero: false,
    reconnectPeriod: 3000,
    connectTimeout: 10000,
  });

  client.on("connect", () => {
    estado.conectado = true;
    client.subscribe([TOPIC.tel, TOPIC.resp, TOPIC.estado, TOPIC.control]);
    $("readings").open = false;
    $("login").hidden = true;
    $("panel").hidden = false;
    $("login-msg").textContent = "";
    if (!pingTimer) {
      pingTimer = setInterval(() => {
        if (client && estado.conectado) client.publish(TOPIC.cmd, "PING");
      }, PING_MS);
    }
    actualizar();
  });

  client.on("error", (err) => {
    if (err.code === 4 || err.code === 5) {
      salir();
      $("login-msg").textContent = "Incorrect username or password";
    } else {
      $("login-msg").textContent = "Error: " + err.message;
    }
  });

  client.on("close", () => {
    estado.conectado = false;
    releaseButton();
    actualizar();
  });

  client.on("message", recibir);
}

function salir() {
  releaseButton();
  clearInterval(pingTimer);
  pingTimer = null;
  if (client) client.end(true);
  client = null;
  estado.conectado = false;
  $("panel").hidden = true;
  $("login").hidden = false;
}

function enviar(cmd) {
  if (!client || !estado.conectado) return;
  client.publish(TOPIC.cmd, cmd, { qos: 1 });
  agregarLog("> " + cmd);
}

function recibir(topic, payload) {
  const msg = payload.toString().trim();
  if (topic === TOPIC.tel) leerTrama(msg);
  else if (topic === TOPIC.resp) { if (msg.startsWith("ERR") && !msg.startsWith("ERR BUSY MANUAL") && heldButton) releaseButton(); accepted(msg); agregarLog(msg); }
  else if (topic === TOPIC.estado) estado.esp = msg;
  else if (topic === TOPIC.control) estado.control = msg;
  actualizar();
}

function leerTrama(msg) {
  const f = msg.split(",");
  if (f[0] !== "D" || f.length < 15) return;
  $("t-manual").textContent = NOMBRES.manual[f[14]] ?? f[14];
  $("t-estado").textContent = NOMBRES.estado[f[1]] ?? f[1];
  $("t-rpm").textContent = f[2];
  $("t-visc").textContent = f[3];
  $("t-temp").textContent = f[4] + " °C";
  $("t-agua").textContent = f[5] + " mL";
  $("t-intentos").textContent = f[6];
  $("t-aire").textContent = f[7] === "1" ? "YES" : "NO";
  $("t-pos").textContent = NOMBRES.pos[f[8]] ?? f[8];
  $("t-color").textContent = NOMBRES.color[f[9]] ?? f[9];
  $("t-target").textContent = NOMBRES.target[f[10]] ?? f[10];
  $("t-output").textContent = NOMBRES.output[f[11]] ?? f[11];
  $("plc").textContent = NOMBRES.plc[f[12]] ?? f[12];
  estado.mode = f[13] === "0" ? "manual" : "auto";
  estado.auto = Number(f[1]);
  estado.manual = Number(f[14]);
  const manual = estado.mode === "manual" ? estado.manual : 0;
  $("sensor-temp").textContent = manual === 3 ? "Measuring?" : $("t-temp").textContent;
  $("sensor-color").textContent = manual === 1 ? "Reading?" : $("t-color").textContent;
  $("song").textContent = manual === 8 ? "Playing Ring Spiderman" : "Idle";
}

function actualizar() {
  const panel = $("panel");
  if (!estado.conectado || estado.esp !== "online") {
    $("sensor-temp").textContent = $("sensor-color").textContent = $("song").textContent = "?";
  }
  panel.dataset.mode = estado.mode || "";
  $("lock").hidden = estado.mode !== "auto";
  if (!frame && !panel.hidden) frame = requestAnimationFrame(drawTower);
  $("conn").textContent = estado.conectado ? "CONNECTED" : "DISCONNECTED";
  $("esp").textContent = estado.esp === "online" ? "ONLINE" : "OFFLINE";
  $("control").textContent = estado.control;
  $("mode").textContent = estado.mode === "manual" ? "MANUAL" : estado.mode === "auto" ? "AUTOMATIC" : "—";

  const puede = estado.conectado && estado.esp === "online" && estado.control === "ON";

  $("aviso").textContent =
    !estado.conectado ? "Disconnected from broker" :
    estado.esp !== "online" ? "Viscometer is offline" :
    estado.control !== "ON" ? "Remote control is disabled in LabVIEW" : "";

  if (heldButton && (!puede || estado.mode !== "manual")) releaseButton();
  const enManual = estado.mode === "manual";
  const manualLibre = enManual && estado.manual === 0;
  const autoLibre = estado.mode === "auto" && estado.auto === 0;

  document.querySelectorAll("[data-cmd]").forEach((btn) => {
    const need = btn.dataset.need;
    btn.disabled = !puede ||
      (need === "idle" && btn !== heldButton && (!manualLibre || heldButton !== null)) ||
      (need === "manual" && !enManual) ||
      (need === "auto" && !autoLibre);
  });
}

function agregarLog(texto) {
  const li = document.createElement("li");
  li.textContent = new Date().toLocaleTimeString() + "  " + texto;
  $("log").prepend(li);
  while ($("log").children.length > 50) $("log").lastChild.remove();
}

const scene = $("tower");
const brush = scene.getContext("2d");
const manualActions = ["", "C", "D", "T", "S", "U", "W", "P", "B", "O", "F", "X", "E", "R"];
const autoActions = ["", "CAL", "C", "S", "CLEAN", "F", "MIX", "WAIT"];
let pulse = "", pulseEnd = 0, lift = 0.5, lastFrame = 0, frame = 0;
function accepted(message) {
  const match = /^OK (U|D|P|S|W|F|O|X|B|R|T|C|E|STOP)$/.exec(message);
  if (!match) return;
  pulse = match[1];
  if (pulse === "B") $("song").textContent = "Playing Ring Spiderman";
  if (pulse === "T") $("sensor-temp").textContent = "Measuring?";
  if (pulse === "C") $("sensor-color").textContent = "Reading?";
  pulseEnd = performance.now() + 950;
}
function drawTower(time) {
  frame = 0;
  if ($("panel").hidden) return;
  const live = estado.conectado && estado.esp === "online";
  const action = !live ? "" : estado.mode === "auto" ? autoActions[estado.auto] :
    manualActions[estado.manual] || (time < pulseEnd ? pulse : "");
  const dt = Math.min(0.1,(time-lastFrame)/1000);
  lastFrame=time;
  if(action==="U" || action==="D") lift=Math.max(0,Math.min(1,lift+(action==="U"?-1:1)*dt));
  const slow = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tick = slow ? 0 : Math.floor(time/110);
  function rect(x,y,w,h,c){brush.fillStyle=c;brush.fillRect(x,y,w,h);}
  const ivory="#e5dfc7", shade="#a29f94", pale="#fff4d8", dark="#172536", steel="#889eab";
  brush.clearRect(0,0,176,100);
  rect(17,91,142,2,"#38708a");
  // Rear rails and threaded lead screw.
  for(const x of [64,108]){rect(x,12,3,72,steel);rect(x,12,1,72,"#d5e4e2");}
  rect(72,13,3,62,"#686e73");for(let y=14;y<76;y+=3)rect(71,y,5,1,"#c6b99d");
  // Acrylic frame, top crossbar and front uprights.
  for(const x of [55,116]){rect(x,7,6,79,shade);rect(x,7,4,79,ivory);}
  rect(55,5,67,7,ivory);rect(55,5,67,2,pale);rect(60,12,56,2,shade);
  rect(61,27,55,3,ivory);
  const y=29+Math.round(lift*18);
  rect(69,y,40,5,shade);rect(69,y,40,3,pale);
  rect(81,y+4,16,10,dark);rect(83,y+5,4,8,steel);
  rect(86,y+14,4,10,"#ced9d0");
  // Red mask on the moving carriage.
  rect(83,y-8,10,8,"#ee4d4e");rect(85,y-10,6,2,"#ee4d4e");rect(84,y-6,3,2,pale);rect(89,y-6,3,2,pale);
  // Fixed tube and delivery nozzle.
  rect(60,2,19,3,"#aeced1");rect(58,4,3,17,"#aeced1");rect(77,4,3,13,"#aeced1");rect(79,16,3,15,"#aeced1");
  rect(79,31,3,20,"#aeced1");
  rect(77,66,24,5,dark);rect(78,71,22,9,ivory);rect(78,78,22,3,shade);
  rect(66,82,45,6,dark);rect(68,88,4,4,steel);rect(105,88,4,4,steel);
  for(const [x,c] of [[35,"#dd514f"],[126,"#456dd7"]]){rect(x,73,17,15,c);rect(x-1,72,19,3,c);rect(x+2,72,13,2,dark);}
  if(action==="P" || action==="CLEAN")for(let i=0;i<3;i++)rect(79,52+(tick+i*4)%13,2,3,"#6eeaff");
  if(["S","W","MIX","CAL","CLEAN"].includes(action))rect(80+(tick%4)*2,67,8,2,"#74e9e2");
  if(action==="F"){rect(111,60,3,3,pale);for(let i=0;i<4;i++){const a=(i+tick/4)*Math.PI/2;rect(111+Math.round(5*Math.cos(a)),60+Math.round(5*Math.sin(a)),3,3,"#89e6dc");}}
  if(action==="C" || action==="T")rect(77,62+tick%4,24,2,action==="C"?"#fe6064":"#ffa758");
  if(action==="B")for(let i=0;i<3;i++)rect(123+i*4,33-i,2,2+i*2,"#ffd373");
  const names={U:"Raising",D:"Lowering",P:"Pumping",F:"Drying · Fan on",W:"Washing",S:"Measuring sample",O:"Stop motor",X:"Stop fan",B:"Buzzer",R:"Homing",C:"Reading color",T:"Reading temperature",E:"Emergency stop",STOP:"Stop",CAL:"Calibrating",CLEAN:"Wash / pump / temperature",MIX:"Stirring",WAIT:"Waiting for output"};
  const label=!live?"Offline":estado.mode===null?"Waiting for telemetry":names[action]||"Idle";
  if($("activity").textContent!==label)$("activity").textContent=label;
  frame=requestAnimationFrame(drawTower);
}
