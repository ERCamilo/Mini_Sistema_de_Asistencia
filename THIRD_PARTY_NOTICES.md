# Third-party notices

## QR Code Generator for JavaScript

The vendored file `vendor/qrcode.js` is the upstream **QR Code Generator for
JavaScript** by **Kazuhiko Arase** (`http://www.d-project.com/`). It is licensed
under the **MIT License**. The file also contains the upstream QR Code
trademark notice for DENSO WAVE INCORPORATED.

Pinned vendored SHA-256 (exact bytes):

`18ae399f81182bc9de916e9c77b195df20cc58d6f2d55a62b085a299f1bf1780`

MIT License

Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Firebase JavaScript SDK 13.5.1 (App y Auth modular)

`vendor/firebase-modular.js` es un bundle generado de los módulos oficiales `firebase/app` y `firebase/auth` de `firebase@13.5.1`, sin imports Compat ni CDN. Licencia Apache-2.0 en `vendor/FIREBASE_LICENSE`. Fuente: https://github.com/firebase/firebase-js-sdk. Versiones internas App 0.16.8 y Auth 1.13.13. La constante SDK_VERSION de @firebase/app 0.16.8 informa 13.5.0 aunque la distribución firebase fijada es 13.5.1; se conserva ese valor upstream sin modificar. Google OAuth requiere conexión al proveedor.

Reproducción: `npm ci --prefix scripts/firebase-modular` y `node scripts/firebase-modular/build.mjs`. Dependencias de construcción aisladas, no se publican ni se instalan en el cliente.

SHA-256: `96e7787109a2a5d663eac36f618556aa56a1e1c1aaa52301c0676d9e5afa78bb`.

## WhatsApp brand asset

`vendor/whatsapp-official-logo.png` is the unchanged local PNG prepared from the official WhatsApp brand resource at [Meta's WhatsApp brand page](https://www.meta.com/en-gb/brand/resources/whatsapp/whatsapp-brand/). Source, transformation, retrieval evidence and checksums are retained in `vendor/whatsapp-official-logo.provenance.json`. WhatsApp and its logo are trademarks of their respective owners. This attribution records provenance, not an additional license grant or endorsement. The asset labels the explicit user-controlled file handoff; it does not imply an integrated WhatsApp sender.
