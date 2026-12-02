const BROKER_URL = "wss://TU_ADDRESS_DE_EMQX:8084/mqtt";
const PING_MS = 2000;

const TOPIC = {
  cmd: "visco/cmd",
  tel: "visco/tel",
  resp: "visco/resp",
  estado: "visco/estado",
  control: "visco/control",
};

const NOMBRES = {
  estado: ["IDLE", "CALIBRACION", "LEYENDO COLOR", "MIDIENDO MUESTRA", "LAVADO / BOMBA / TEMP", "SECANDO", "REVOLVIENDO", "ESPERANDO SALIDA"],
  pos: ["BASE", "MEDICION", "LAVADO", "SALIDA"],
  color: ["—", "ROJO", "AZUL"],
  target: ["—", "HIGH", "LOW"],
  output: ["—", "HIGH", "LOW", "WASTE"],
  plc: ["OK", "FAULT", "PARO DE EMERGENCIA"],
  manual: ["IDLE", "LEYENDO COLOR", "BAJANDO", "MIDIENDO TEMPERATURA", "MIDIENDO MUESTRA", "SUBIENDO", "LAVANDO", "BOMBEANDO", "BUZZER", "APAGANDO MOTOR", "SECANDO", "APAGANDO VENTILADOR", "EMERGENCIA", "RESET"],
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

document.querySelectorAll("[data-cmd]").forEach((btn) => {
  btn.addEventListener("click", () => enviar(btn.dataset.cmd));
});

function conectar(user, pass) {
  $("login-msg").textContent = "Conectando...";

  client = mqtt.connect(BROKER_URL, {
    username: user,
    password: pass,
    clientId: "web-" + Math.random().toString(16).slice(2, 10),
    reconnectPeriod: 3000,
    connectTimeout: 10000,
  });

  client.on("connect", () => {
    estado.conectado = true;
    client.subscribe([TOPIC.tel, TOPIC.resp, TOPIC.estado, TOPIC.control]);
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
      $("login-msg").textContent = "Usuario o contraseña incorrectos";
    } else {
      $("login-msg").textContent = "Error: " + err.message;
    }
  });

  client.on("close", () => {
    estado.conectado = false;
    actualizar();
  });

  client.on("message", recibir);
}

function salir() {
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
  else if (topic === TOPIC.resp) agregarLog(msg);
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
  $("t-aire").textContent = f[7] === "1" ? "SI" : "NO";
  $("t-pos").textContent = NOMBRES.pos[f[8]] ?? f[8];
  $("t-color").textContent = NOMBRES.color[f[9]] ?? f[9];
  $("t-target").textContent = NOMBRES.target[f[10]] ?? f[10];
  $("t-output").textContent = NOMBRES.output[f[11]] ?? f[11];
  $("plc").textContent = NOMBRES.plc[f[12]] ?? f[12];
  estado.mode = f[13] === "0" ? "manual" : "auto";
  estado.auto = Number(f[1]);
  estado.manual = Number(f[14]);
}

function actualizar() {
  $("conn").textContent = estado.conectado ? "CONECTADO" : "SIN CONEXION";
  $("esp").textContent = estado.esp === "online" ? "EN LINEA" : "DESCONECTADA";
  $("control").textContent = estado.control;
  $("mode").textContent = estado.mode === "manual" ? "MANUAL" : estado.mode === "auto" ? "AUTOMATICO" : "—";

  const puede = estado.conectado && estado.esp === "online" && estado.control === "ON";

  $("aviso").textContent =
    !estado.conectado ? "Sin conexión con el broker" :
    estado.esp !== "online" ? "El viscosímetro está desconectado" :
    estado.control !== "ON" ? "LabVIEW no ha habilitado el control remoto" : "";

  const enManual = estado.mode === "manual";
  const manualLibre = enManual && estado.manual === 0;
  const autoLibre = estado.mode === "auto" && estado.auto === 0;

  document.querySelectorAll("[data-cmd]").forEach((btn) => {
    const need = btn.dataset.need;
    btn.disabled = !puede ||
      (need === "idle" && !manualLibre) ||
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
