# PlayCanvas Port (`pilaksasa-game`)

Полный автономный порт игры на движок **PlayCanvas 2.x** (`vendor/playcanvas.min.js`). Оригинальные файлы в корне `d:\pilaksasa-game` не изменены.

## Запуск

```bash
cd playcanvas-port
node server.js
```

После запуска откройте в браузере:
- Основная игра (с интро): `http://localhost:6767/`
- Игра без интро: `http://localhost:6767/no-intro`
- Редактор персонажей: `http://localhost:6767/editor`

## Соответствие модулей

| Оригинал (Three.js) | PlayCanvas-порт |
| --- | --- |
| `THREE.WebGLRenderer` / `Scene` / `PerspectiveCamera` | `engine/core/scene-manager.js` (`pc.Application`, `app.root`, camera/light components, `pc.FOG_LINEAR`) |
| `THREE.*` геометрии, материалы, текстуры, инстансинг, GLB | `engine/core/pc-kit.js` и `engine/core/pc-runtime.js` (`pc.Entity`, `pc.Mesh`, `pc.MeshInstance`, `pc.StandardMaterial`, `pc.BasicMaterial`, `pc.Texture`, `pc.Asset` container loader) |
| `engine/software-renderer.js` | `engine/software-renderer.js` (`createSoftwareFallbackBanner` при отсутствии WebGL) |
| `editor.html` (`OrbitControls`, `TransformControls`, `OBJLoader`) | `editor.html` + `engine/core/pc-editor-helpers.js` |
| `models/`, `textures/`, `sounds/`, JSON | Полностью скопированы в `playcanvas-port/` (автономный запуск) |
| `server.js` (WebSocket `ws`) | `playcanvas-port/server.js` (1-в-1 совместимый протокол + раздача `/vendor/`) |

## Особенности порта (PlayCanvas)

- В PlayCanvas 2.x `app.scene.fog` является объектом `FogParams` (`type = pc.FOG_LINEAR`, `start`, `end`, `color`).
- Для текстур блоков используется nearest/pixelated фильтрация (`pc.FILTER_NEAREST`, `mipmaps: false`).
- Повороты `pc.Entity` задаются в градусах / кватернионах (`pc.Quat`), поэтому конверсия из радианов (`YXZ`/`XYZ`) инкапсулирована в `pc-kit.js` и `pc-runtime.js`.
- Для усечённых цилиндров используется `pc.ConeGeometry({ baseRadius, peakRadius, height })`, т.к. `pc.CylinderGeometry` в PlayCanvas 2.x принимает единый `radius`.
- Загрузка `.glb` моделей выполняется нативным контейнерным загрузчиком PlayCanvas (`pc.Asset(..., 'container', ...)`) с сохранением кэша Blob URL из IndexedDB (`window._glbBlobUrls`).
