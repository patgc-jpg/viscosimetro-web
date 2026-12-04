# Viscosímetro web

Página para controlar el viscosímetro en modo manual por internet. Se conecta al broker MQTT (EMQX) por WebSocket seguro. El usuario y la contraseña que se escriben en el login son las credenciales del broker; no hay contraseñas en el código.

## Configurar

En `app.js`, primera línea, poner la Address del broker:

```js
const BROKER_URL = "wss://TU_ADDRESS_DE_EMQX:8084/mqtt";
```

## Probar

Abrir `index.html` con doble clic. No necesita servidor.

## Publicar

Subir los archivos a un repo público de GitHub → **Settings → Pages** → Source: *Deploy from a branch* → rama `main`, carpeta `/ (root)`.

## Para quien haga el diseño

Todo se puede cambiar (HTML, `style.css`, textos, orden) **excepto** lo que usa `app.js`:

- Los `id`: `login`, `login-form`, `user`, `pass`, `login-msg`, `panel`, `logout`, `conn`, `esp`, `control`, `mode`, `plc`, `aviso`, `log`, y todos los que empiezan con `t-`.
- En los botones: `data-cmd` (el comando que mandan) y `data-need`, que define cuándo se habilitan:
  - `idle`: modo manual y la máquina manual en IDLE.
  - `manual`: modo manual, en cualquier estado.
  - `auto`: modo automático en IDLE.
  - `any`: siempre que haya control.
- El atributo `hidden` en `#login` y `#panel`, que se usa para cambiar de pantalla.

`app.js` deshabilita los botones con `disabled`; el estilo de `button:disabled` es libre.

## Temas MQTT

| Tema | Dirección | Contenido |
|---|---|---|
| `visco/cmd` | página → ESP | Comandos (`MAN`, `AUTO`, `STOP`, letras del modo manual) y `PING` cada 2 s |
| `visco/tel` | ESP → página | Trama `D,estado,rpm,visc,temp,agua,intentos,aire,pos,color,target,salida,plc,modo,estado_manual,integral` cada 1 s |
| `visco/resp` | ESP → página | Respuesta a cada comando (`OK ...` / `ERR ...`) |
| `visco/estado` | ESP → página | `online` / `offline` |
| `visco/control` | ESP → página | `ON` / `OFF` (si LabVIEW habilitó el control web) |

## Botones mantenidos

Los botones con `data-hold` (Raise, Lower, Wash, Measure, Fan, Pump) mandan su letra cada 100 ms mientras se mantienen presionados, igual que LabVIEW. El ESP mantiene la acción mientras siguen llegando letras y la apaga 300 ms después de la última. Los botones de **Cart** (0 Base, 1 Measure, 2 Clean, 3 High, 4 Low, 5 Waste) mueven el carrito y solo funcionan en manual, con el NEMA en home.
