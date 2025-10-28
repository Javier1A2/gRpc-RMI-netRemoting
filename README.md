# Selector gRPC / RMI / .NET - Interfaz y guía completa

Este repositorio contiene una interfaz web (HTML + JS) para crear, desplegar y probar procedimientos remotos. Está pensada como herramienta de prototipado y enseñanza: permite definir procedimientos/funciones, exportar artefactos (por ejemplo un `.proto`), simular invocaciones remotas desde la UI y, opcionalmente, conectar con un backend Node.js que exponga un servidor gRPC real.

Contenido principal
- `index.html` — Interfaz web (UI).
- `app.js` — Lógica del cliente: gestión de procedimientos, ejecución (inline, local simulado, backend), exportadores.
- `styles.css` — Estilos de la UI.
- `server/` — (opcional) ejemplo de backend Node.js con gRPC y endpoints REST (`/procs`, `/invoke`).

Resumen de funcionalidades
- Crear y editar procedimientos/funciones: nombre, parámetros (JSON), tipo (procedure/function), tipo de retorno y cuerpo (pseudocódigo JS).
- Guardado local en `localStorage`.
- Exportación de artefactos:
  - `service.proto` (proto3) para los procedimientos marcados como gRPC.
  - `RemoteInterface.java` para Java RMI (plantilla).
  - `IRemoteService.cs` para .NET (plantilla C#).
- Ejecución en tres modos:
  1. Inline: ejecución rápida en el editor con valores de muestra (sin latencia ni red).
  2. Local (UI): despliegue simulado dentro del navegador; añade latencia simulada y emula llamadas remotas.
  3. Backend (opcional): envía los procedimientos al backend (POST `/procs`) y realiza invocaciones reales mediante un puente REST -> gRPC (`/invoke`).

Seguridad y alcance
- El cuerpo de los procedimientos se evalúa con `new Function(...)` en la UI; esto es inseguro para código no confiable. Usa la herramienta solo en entornos de desarrollo.
- El backend opcional usa `vm2` para ejecutar cuerpos en un sandbox más seguro, pero sigue siendo una solución de prototipado, no para producción.

Cómo usar la UI (pasos rápidos)
1. Abrir `index.html` en tu navegador.
2. Rellenar el formulario con Nombre, Tipo (procedure/function), Parámetros (JSON array), Tipo de retorno y Cuerpo (JS).
   - Ejemplo mínimo listo para pegar:
     - Nombre: `add`
     - Tipo: `function`
     - Parámetros: `[{"name":"x","type":"int"},{"name":"y","type":"int"}]`
     - Tipo de retorno: `int`
     - Cuerpo: `return x + y;`
3. Guardar.
4. Ejecutar de tres maneras:
   - Probar / Ejecutar (inline) — usa valores de muestra (ver sección "Valores de muestra").
   - Desplegar localmente y Ejecutar desde la lista — simula llamada remota con latencia.
   - Modo Backend: seleccionar "Backend", introducir `Backend URL` y pulsar `Enviar al backend` para subir los procedimientos al servidor (ver sección Backend).

Valores de muestra (si no pasas args personalizados)
- `int`, `long`, `short`, `number` → `42`
- `float`, `double` → `3.14`
- `bool`, `boolean` → `true`
- `string`, `char` → `'hola'`
- Otros → `{ sample: true }`

Exportar artefactos
- Botón "Exportar artefacto" genera y descarga los archivos aplicables según los procedimientos definidos.
- `service.proto` (proto3) contiene service PDService con un rpc por cada procedimiento gRPC y mensajes Request/Response básicos.

Backend (opcional) — instalación y uso
El directorio `server/` contiene un ejemplo de backend en Node.js que implementa:
- Un REST bridge (Express) con endpoints:
  - `GET /procs` — devuelve los procedimientos almacenados.
  - `POST /procs` — recibe `{ procs: [...] }`, guarda en `server/procs.json`, genera `service.proto` y (re)arranca un servidor gRPC dinámico.
  - `POST /invoke` — invoca un procedimiento por nombre. Para `protocol: 'grpc'` crea un cliente gRPC y llama al método; para otros protocolos ejecuta el cuerpo en `vm2`.

Cómo ejecutar el backend (Windows PowerShell):

```powershell
cd "c:\Futuro YO\Programación distribuida\Sistema2\server"
npm install
npm start
```

Comportamiento importante a tener en cuenta
- Cuando subes procedimientos al backend (`POST /procs`), el backend escribe `service.proto` en `server/` y arranca (o recarga) su servidor gRPC en `localhost:50051`.
- La UI en modo Backend llamará a `POST {BackendURL}/invoke` para solicitar la ejecución. Si `args` viene vacío, el backend actualmente construye la request gRPC con campos `null` — esto puede provocar resultados distintos (por ejemplo `null + null` -> `0`). Hay una mejora pendiente para rellenar args vacíos con valores de muestra automáticamente.

Ejemplo de payloads
- Campo Parámetros (ejemplo JSON válido):

```json
[{"name":"x","type":"int"},{"name":"y","type":"int"}]
```

- Llamada a `POST /procs` (desde la UI se hace automáticamente):

```json
{
  "procs": [
    {
      "name": "add",
      "type": "function",
      "params": [{"name":"x","type":"int"},{"name":"y","type":"int"}],
      "returnType": "int",
      "body": "return x + y;",
      "protocol": "grpc"
    }
  ]
}
```

Llamada a `POST /invoke` (ejemplo):

```json
{
  "name": "add",
  "protocol": "grpc",
  "args": [42, 42]
}
```

Salida esperada y troubleshooting
- Inline / Local simulado: si `add` usa valores de muestra (42,42) y `return x + y;` verás `84` en logs.
- Backend gRPC: si llamas `/invoke` sin `args` el backend puede enviar `null` y devolver `0` (comportamiento actual). Para garantizar resultados coherentes, pasa `args` explícitos o aplica la mejora pendiente en el backend.

Limitaciones y notas finales
- La UI está pensada para prototipado y enseñanza — no uses `new Function(...)` con código no confiable.
- Las plantillas generadas (`.proto`, `.java`, `.cs`) son minimales y requieren implementación/ajustes para funcionar en servidores reales.
- Próximos pasos recomendados (si trabajas en producción o pruebas avanzadas):
  - Añadir validación de parámetros y editor enriquecido (Monaco/CodeMirror).
  - Implementar servidores nativos Java RMI / .NET y conectar la UI.
  - Mejorar `/invoke` en el backend para rellenar args faltantes con valores de muestra.

Si quieres, actualizo este README para incluir un ejemplo paso a paso con capturas de pantalla y un script de demo que: despliegue el backend, suba un procedimiento `add` y lo invoque end-to-end. Dime si lo añado.
