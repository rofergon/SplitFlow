# SplitFlow · Pagos divididos en Stellar para WooCommerce

[English](README.en.md) · **Español** · [Arquitectura y transacciones de prueba](README.md#how-woocommerce-and-stellar-work-together)

El cliente paga una sola vez en WooCommerce. SplitFlow reparte el importe entre proveedores, creadores y tienda según las reglas del pedido. La versión local v3 permite devoluciones parciales o completas y reparte el saldo en una sola transacción de Stellar.

Consulta la [guía v3](docs/SPLITFLOW-V3.md) para configurar tarifas por volumen, plazos, varias tiendas y el SDK. Una vez iniciado el proyecto, abre el [simulador](http://localhost:3000/demo) o entra por [WooCommerce → SplitFlow](http://localhost:8097/wp-admin/admin.php?page=splitflow) para ver tus ventas, exportar el informe e invitar a proveedores al portal. La demo pública puede usar otra versión.

## Del pedido al reparto

1. El [plugin de WooCommerce](woo/splitflow.php) conecta el pedido con la [API de SplitFlow](server/api.ts) y abre la página de pago. El comercio autoriza la creación del pedido en Stellar.
2. El [contrato de SplitFlow](contract/src/lib.rs), escrito en Rust para [Soroban](https://developers.stellar.org/docs/build/smart-contracts/overview), registra las reglas. Cuando el comprador autoriza el pago, el contrato retiene los fondos durante 90 segundos por defecto. Durante ese plazo puede devolver fondos al comprador original.
3. Una vez vencido el plazo, un [proceso en segundo plano](server/worker.ts) solicita el reparto. El contrato llama al [Stellar Asset Contract (SAC)](https://developers.stellar.org/docs/tokens/stellar-asset-contract) para mover los tokens. Las tres transferencias se completan juntas o se revierten juntas.

El plugin permite configurar por producto las direcciones de sus proveedores, los costes fijos y las regalías. Por ejemplo, una editorial podría pagar a la imprenta una cantidad fija y al autor un porcentaje de cada venta.

**La versión actual funciona en Stellar Testnet.** El instalador local prepara una tienda de prueba, el plugin, la API, el proceso de reparto y el contrato. El plugin por sí solo todavía no habilita pagos en producción. La [versión configurable](docs/SPLITFLOW-V2.md) admite hasta nueve proveedores más la tienda. Usa datos ficticios. Los tokens no tienen valor monetario.

[Probar WooCommerce](https://shop.splitflow.saritudev.com) · [Probar el pago independiente](https://splitflow.saritudev.com) · [Instalar en local](#1-prepara-el-equipo)

Tinta Raíz es un ejemplo de integración en una tienda real. De cada venta simulada, el taller recibe 6 USDC, el ilustrador recibe el 10 % (2 USDC) y la tienda conserva los 12 USDC restantes. La prueba no genera un pedido comercial.

## 1. Prepara el equipo

- Instala Git, Node.js 24 con npm y Rust estable mediante rustup.
- Instala y abre Docker Desktop o inicia Docker Engine con Docker Compose v2 o posterior y contenedores Linux.
- En Windows, instala también las herramientas de compilación de Visual Studio para C++ con el SDK de Windows.
- Mantén la conexión a internet para descargar los componentes y acceder a Stellar Testnet.

## 2. Instala e inicia en una sola terminal

```sh
git clone https://github.com/rofergon/SplitFlow.git
cd SplitFlow
npm ci
npm run local
```

Si ya tienes el repositorio, empieza en `npm ci` dentro de la carpeta del proyecto. Si PowerShell bloquea `npm.ps1`, usa `npm.cmd ci` y `npm.cmd run local`.

**Deja que el instalador cree `.env`.** El archivo `.env.example` sirve de referencia. La primera ejecución puede tardar varios minutos. Compila y despliega el contrato, crea las cuentas de prueba, inicia las bases de datos, configura WordPress con WooCommerce y arranca la API, el proceso de pagos y el checkout.

Espera a que Next.js muestre **Ready** y deja la terminal abierta.

## 3. Prueba una compra

| Página | Qué hacer |
| --- | --- |
| [Tienda WooCommerce](http://localhost:8097) | En **Horizon T-shirt**, pulsa **Add to cart** y luego **Checkout**. Conserva los datos ficticios y selecciona **SplitFlow · Stellar Testnet**. Pulsa **Place order** y después **Pagar 20 USDC**. |
| [Administración de WordPress](http://localhost:8097/wp-admin/) | Entra con el usuario `demo` y el valor de `WP_PASSWORD` en tu `.env`. En **WooCommerce → Orders**, el pedido debe pasar de pendiente a **Processing** tras la confirmación. |
| [Checkout directo](http://localhost:3000/checkout) | Pulsa **Probar demo** y **Pagar 20 USDC**. Para probar el reembolso sin pasar por la tienda, pulsa **Solicitar devolución** durante la cuenta atrás. |

El primer pago crea una cuenta temporal en esa pestaña y le asigna 100 USDC de prueba. El contrato retiene el pago durante **90 segundos**. Para reembolsar una compra de WooCommerce, inicia sesión en administración antes de pagar. Abre el pedido pagado, pulsa **Refund**, indica el total de 20 y confirma el reembolso **a través de SplitFlow** dentro del plazo. El reembolso manual de WooCommerce solo modifica el registro de la tienda.

Si dejas pasar el plazo, el proceso de pagos reparte 6 USDC al taller, 2 al ilustrador y 12 a la tienda. La confirmación puede tardar unos segundos más.

**Prueba automática opcional.** Con la aplicación en marcha, abre otra terminal en el proyecto y ejecuta `npm run test:woo`. Crea y paga su propio pedido de prueba, comprueba la notificación del pago y verifica que WooCommerce rechace una firma reutilizada.

## 4. Detén o vuelve a iniciar

- Pulsa **Ctrl+C** y ejecuta `docker compose stop` para detener también los contenedores.
- Para volver a iniciar, ejecuta **`npm run local`**.
- Conserva el archivo privado `.env` y los volúmenes de Docker. Si borras los volúmenes, perderás los pedidos y la configuración de la tienda.

## Si algo falla

| Problema | Qué revisar |
| --- | --- |
| Docker no responde o hay un puerto ocupado | Comprueba `docker compose version`, abre Docker y libera los puertos `3000`, `3401`, `8097` y `55439`. |
| Faltan claves en `.env` | Si copiaste la plantilla y nunca usaste la tienda, mueve esa copia fuera del proyecto. Si ya tenías una instalación, restaura el archivo original. |
| Falló una descarga o Testnet tardó demasiado | Revisa la conexión y repite `npm run local` conservando `.env`. |
| No aparece SplitFlow | La tienda de demostración usa el checkout clásico con `[woocommerce_checkout]` y requiere reglas válidas para cada producto o la camiseta de ejemplo por separado. Comprueba el carrito y vuelve a iniciar la aplicación. |
| El pedido sigue pendiente | Comprueba la [API](http://localhost:3000/api/config), ejecuta `docker compose ps` y revisa los mensajes de la terminal. WordPress debe poder acceder al puerto 3401 del equipo. |

Usa la tienda aislada incluida en el proyecto. El plugin modifica los campos de facturación y muestra USDC en lugar de USD sin convertir la moneda. Consulta el [manual técnico en inglés](OPERATIONS.md) para ver las pruebas, las limitaciones y el despliegue en servidor.

## Prueba de Tinta Raíz con Varial

Para probar la tienda publicada solo necesitas Chrome, la extensión y el enlace de invitación. Puedes saltarte la instalación local.

1. Instala [Varial Wallet (antes Freighter)](https://chromewebstore.google.com/detail/varial-wallet/bcacfldlkkdogcmkkibnjlakofdplcbk). En la extensión, pulsa el nombre de la cuenta, abre ⚙️ → **Network** y selecciona **Test Net** en **Current Network**. [Guía de Stellar](https://developers.stellar.org/docs/build/guides/freighter/connect-testnet).
2. Si aparece **Activate your wallet**, comprueba primero la cuenta y la red. Si la cuenta aún no existe en Testnet, pulsa **Fund with Friendbot**. Si ya recibió XLM, cierra y vuelve a abrir la extensión. El importe en dólares de la pantalla principal no indica cuántos XLM de prueba tienes.
3. Abre la invitación en ese mismo navegador. Se abrirá **Frailejón del páramo**. Elige talla y color, añade la camiseta al carrito y pulsa **Finalizar compra**. No necesitas iniciar sesión ni rellenar datos personales.
4. Pulsa **Test with my wallet · Testnet** y después **Sign 20.00 test USDC in wallet**. Conecta la cuenta de Testnet. Si es tu primera vez, aprueba primero la autorización para recibir el activo (*trustline*). SplitFlow solicita 100 USDC de prueba al emisor al preparar la cuenta. No tienes que buscar el token en **Add**. Revisa y firma el pago de 20 USDC por separado.
5. Consulta el recibo. Durante 90 segundos puedes solicitar el reembolso completo. Después, el contrato distribuye 6 USDC al taller, 2 al ilustrador y 12 a la tienda cuando se ejecuta la liquidación.

El precio de simulación se configura por producto. No convierte el precio en COP, no crea un pedido comercial y no genera envíos. El acceso dura dos horas por navegador. Si ves Wompi o Mercado Pago, vuelve a abrir la invitación antes de seguir. **Exit test mode** restaura el checkout normal.

Sin invitación, puedes usar el [checkout independiente](https://splitflow.saritudev.com) y elegir **Pay with Varial (Freighter)** o la cuenta temporal. El [emisor publicado](https://splitflow.saritudev.com/api/config) es propio de esta demo. Nunca introduzcas tu frase de recuperación en SplitFlow.
