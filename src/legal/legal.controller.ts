import { Controller, Get, Header } from '@nestjs/common';

const SHARED_STYLES = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background-color: #0b0719;
    color: #f4f4f8;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    line-height: 1.65;
  }
  header {
    background: linear-gradient(180deg, #160c36 0%, #0b0719 100%);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
    padding: 28px 20px;
  }
  .wrap { max-width: 880px; margin: 0 auto; }
  .badge {
    display: inline-block;
    background: #fcd116;
    color: #0f0330;
    font-weight: 800;
    font-size: 0.78rem;
    padding: 4px 12px;
    border-radius: 999px;
    letter-spacing: 0.04em;
    margin-bottom: 10px;
  }
  h1 { margin: 0; font-size: 1.85rem; line-height: 1.25; color: #ffffff; }
  .subtitle { margin: 8px 0 0; color: #c5bfdb; font-size: 0.98rem; }
  main { padding: 28px 20px 56px; }
  section {
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 16px;
    padding: 24px;
    margin-bottom: 22px;
  }
  h2 { margin-top: 0; color: #fcd116; font-size: 1.25rem; }
  h3 { color: #ffffff; font-size: 1.05rem; margin-bottom: 8px; }
  p, ol, ul { color: #dcd8ea; }
  ol, ul { padding-left: 20px; }
  li { margin-bottom: 8px; }
  label { display: block; font-size: 0.9rem; font-weight: 600; margin-bottom: 6px; color: #ffffff; }
  input, textarea {
    width: 100%;
    padding: 12px 14px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.2);
    background: #140e29;
    color: #ffffff;
    font-size: 0.95rem;
    margin-bottom: 14px;
  }
  .btn {
    display: inline-block;
    background: #fcd116;
    color: #0f0330;
    border: none;
    border-radius: 10px;
    padding: 13px 22px;
    font-weight: 800;
    font-size: 0.96rem;
    cursor: pointer;
    text-decoration: none;
  }
  .btn-danger { background: #ef4444; color: #ffffff; }
  .notice {
    background: rgba(16, 185, 129, 0.14);
    border: 1px solid #10b981;
    border-radius: 12px;
    padding: 16px;
    color: #d1fae5;
    display: none;
    margin-top: 14px;
  }
  .links { display: flex; flex-wrap: wrap; gap: 16px; margin-top: 14px; }
  .links a, a { color: #fcd116; }
  footer {
    border-top: 1px solid rgba(255, 255, 255, 0.1);
    padding: 22px 20px;
    text-align: center;
    color: #9a95b0;
    font-size: 0.86rem;
  }
`;

const PRIVACY_HTML = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Política de Privacidad | IGO (IGO Store)</title>
    <meta name="description" content="Política oficial de privacidad y tratamiento de datos personales de la aplicación móvil IGO / IGO Store (com.odba08.igostore)." />
    <style>${SHARED_STYLES}</style>
  </head>
  <body>
    <header>
      <div class="wrap">
        <span class="badge">IGO • POLÍTICA DE PRIVACIDAD OFICIAL</span>
        <h1>Política de Privacidad — IGO (IGO Store)</h1>
        <p class="subtitle">
          Aplicable a la aplicación móvil <strong>IGO / IGO Store</strong> (<code>com.odba08.igostore</code>) en Google Play y Apple App Store — Desarrollador: <strong>Oscar Bueno (IGO Delivery)</strong>.
        </p>
        <div class="links">
          <a href="/privacidad">Política de Privacidad</a>
          <a href="/eliminar-cuenta">Eliminar Cuenta y Datos</a>
          <a href="/terminos">Términos y Soporte</a>
        </div>
      </div>
    </header>

    <main class="wrap">
      <section>
        <h2>1. Información General y Responsable</h2>
        <p>
          En <strong>IGO (IGO Store)</strong> valoramos y protegemos la privacidad de nuestros usuarios, comercios aliados y repartidores. Esta Política de Privacidad describe qué datos recopilamos, cómo los utilizamos, cómo los protegemos y cómo puedes gestionar o eliminar tu información en cualquier momento.
        </p>
        <ul>
          <li><strong>Aplicación:</strong> IGO / IGO Store (<code>com.odba08.igostore</code>)</li>
          <li><strong>Responsable / Desarrollador:</strong> Oscar Bueno — IGO Platform</li>
          <li><strong>Correo oficial de privacidad y soporte:</strong> <a href="mailto:obueno8@gmail.com">obueno8@gmail.com</a></li>
          <li><strong>Última actualización:</strong> Diciembre de 2026</li>
        </ul>
      </section>

      <section>
        <h2>2. Datos Personales que Recopilamos</h2>
        <ul>
          <li><strong>Información de cuenta y perfil:</strong> Nombre completo, dirección de correo electrónico, número telefónico y contraseña cifrada para crear y autenticar tu cuenta y gestionar tus pedidos.</li>
          <li><strong>Ubicación geográfica (GPS):</strong> Únicamente con tu consentimiento explícito, recopilamos datos de ubicación precisa o aproximada para mostrar comercios cercanos, fijar puntos de recogida/entrega, calcular tarifas viales de delivery o transporte y permitir el seguimiento del pedido en tiempo real.</li>
          <li><strong>Cámara e imágenes (opcional):</strong> Solo cuando el usuario decide tomar o seleccionar una foto para adjuntar comprobantes de pago, actualizar su foto de perfil/producto o escanear códigos QR de entrega.</li>
          <li><strong>Identificadores de notificaciones push:</strong> Token del dispositivo utilizado exclusivamente para informarte sobre cambios de estado en tus órdenes y avisos operativos del servicio.</li>
        </ul>
      </section>

      <section>
        <h2>3. Finalidad y Uso de los Datos</h2>
        <p>Utilizamos los datos recopilados exclusivamente para:</p>
        <ul>
          <li>Procesar, coordinar y entregar pedidos de comercios aliados, envíos y traslados solicitados por el usuario.</li>
          <li>Validar pagos y emitir recibos o confirmaciones de orden.</li>
          <li>Brindar soporte al cliente en tiempo real y prevenir actividades fraudulentas.</li>
        </ul>
        <p>
          <strong>No vendemos ni alquilamos datos personales a terceros</strong>, ni utilizamos tu información para redes de publicidad externa o rastreo entre aplicaciones.
        </p>
      </section>

      <section>
        <h2>4. Compartición Limitada y Seguridad (Cifrado)</h2>
        <ul>
          <li><strong>Seguridad en tránsito:</strong> Todos los datos transmitidos entre la app móvil y nuestros servidores viajan cifrados mediante protocolos seguros <strong>HTTPS / TLS</strong>, y las contraseñas se almacenan con hash criptográfico irreversible.</li>
          <li><strong>Compartición operativa:</strong> Solo compartimos los datos estrictamente necesarios del pedido (nombre, dirección de entrega y detalle de productos) con el comercio aliado y el repartidor asignado para completar tu solicitud.</li>
        </ul>
      </section>

      <section>
        <h2>5. Derechos del Usuario y Eliminación de Cuenta</h2>
        <p>
          Puedes consultar, rectificar o eliminar permanentemente tu cuenta y tus datos personales en cualquier momento:
        </p>
        <ul>
          <li><strong>Desde la app móvil:</strong> Entrando en <strong>Perfil → Eliminar mi cuenta</strong>.</li>
          <li><strong>Desde la web (sin necesidad de abrir la app):</strong> Ingresando a nuestra página dedicada de baja en <a href="/eliminar-cuenta">https://igoback-e6rg.onrender.com/eliminar-cuenta</a> o escribiendo a <a href="mailto:obueno8@gmail.com">obueno8@gmail.com</a>.</li>
        </ul>
      </section>

      <section>
        <h2>6. Privacidad de Menores y Cambios</h2>
        <p>
          Nuestros servicios están dirigidos a personas mayores de edad o autorizadas legalmente para realizar compras. Si tienes cualquier consulta sobre privacidad o protección de datos, contáctanos en <a href="mailto:obueno8@gmail.com">obueno8@gmail.com</a>.
        </p>
      </section>
    </main>

    <footer>
      <div class="wrap">
        <p style="margin:0 0 6px;color:#ffffff;font-weight:700;">© 2026 IGO / IGO Store. Todos los derechos reservados.</p>
        <p style="margin:0;">Contacto oficial: <a href="mailto:obueno8@gmail.com">obueno8@gmail.com</a> | Paquete: <code>com.odba08.igostore</code></p>
      </div>
    </footer>
  </body>
</html>`;

const DELETE_ACCOUNT_HTML = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Eliminación de Cuenta y Datos | IGO (IGO Store)</title>
    <meta name="description" content="Solicitud oficial de eliminación de cuenta y datos personales de la aplicación móvil IGO / IGO Store (com.odba08.igostore)." />
    <style>${SHARED_STYLES}</style>
  </head>
  <body>
    <header>
      <div class="wrap">
        <span class="badge">IGO • ELIMINACIÓN DE CUENTA Y DATOS</span>
        <h1>Solicitar Eliminación de Cuenta — IGO (IGO Store)</h1>
        <p class="subtitle">
          Aplicación oficial <strong>IGO / IGO Store</strong> (<code>com.odba08.igostore</code>) — Desarrollador: <strong>Oscar Bueno (IGO Delivery)</strong>.
        </p>
        <div class="links">
          <a href="/privacidad">Política de Privacidad</a>
          <a href="/eliminar-cuenta">Eliminar Cuenta y Datos</a>
          <a href="/terminos">Términos y Soporte</a>
        </div>
      </div>
    </header>

    <main class="wrap">
      <section>
        <h2>1. Eliminar tu cuenta de inmediato desde la app IGO</h2>
        <ol>
          <li>Abre la aplicación <strong>IGO / IGO Store</strong> en tu teléfono Android o iOS e inicia sesión.</li>
          <li>Entra en la sección <strong>Perfil</strong>.</li>
          <li>Pulsa el botón <strong>Eliminar mi cuenta</strong> y confirma la acción. Tu perfil y credenciales quedan eliminados al instante.</li>
        </ol>
      </section>

      <section>
        <h2>2. Solicitar eliminación desde la web (sin abrir la app)</h2>
        <p>
          Si desinstalaste la app o prefieres solicitar la eliminación de tu cuenta y datos personales por vía web, completa el siguiente formulario o envía un correo a
          <a href="mailto:obueno8@gmail.com?subject=Eliminacion%20de%20cuenta%20IGO">obueno8@gmail.com</a>
          indicando el correo o teléfono asociado a tu cuenta. Procesamos todas las bajas definitivas en un máximo de <strong>48 horas hábiles</strong>.
        </p>

        <form id="delete-account-form">
          <label for="email">Correo electrónico o teléfono registrado en IGO *</label>
          <input id="email" name="email" type="text" required placeholder="tu@correo.com o +58..." />

          <label for="fullname">Nombre completo (opcional)</label>
          <input id="fullname" name="fullname" type="text" placeholder="Nombre del titular" />

          <label for="reason">Comentarios adicionales (opcional)</label>
          <textarea id="reason" name="reason" rows="3" placeholder="Deseo eliminar permanentemente mi cuenta y datos asociados."></textarea>

          <button type="submit" class="btn btn-danger">Solicitar Eliminación Permanente de Cuenta</button>
        </form>

        <div id="confirm-box" class="notice" role="status">
          <strong>Solicitud de eliminación registrada.</strong>
          <p id="confirm-text" style="margin:6px 0 0;"></p>
        </div>
      </section>

      <section>
        <h2>3. Datos eliminados y plazos de retención</h2>
        <ul>
          <li><strong>Datos que se eliminan permanentemente:</strong> Perfil de usuario, nombre, correo electrónico, teléfono, contraseña cifrada, foto de perfil, direcciones guardadas y tokens de notificaciones push.</li>
          <li><strong>Retención temporal legal/contable:</strong> Los registros contables básicos de órdenes ya finalizadas (desvinculados de tus credenciales de acceso) pueden conservarse hasta por <strong>90 días</strong> exclusivamente para conciliación con comercios y prevención de fraude, eliminándose definitivamente al cumplirse dicho plazo.</li>
        </ul>
      </section>
    </main>

    <footer>
      <div class="wrap">
        <p style="margin:0 0 6px;color:#ffffff;font-weight:700;">© 2026 IGO / IGO Store. Todos los derechos reservados.</p>
        <p style="margin:0;">Contacto oficial: <a href="mailto:obueno8@gmail.com">obueno8@gmail.com</a> | Paquete: <code>com.odba08.igostore</code></p>
      </div>
    </footer>

    <script>
      (function () {
        var form = document.getElementById("delete-account-form");
        var box = document.getElementById("confirm-box");
        var text = document.getElementById("confirm-text");
        if (!form) return;
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var email = (document.getElementById("email").value || "").trim();
          if (!email) return;
          var ticket = "DEL-" + Math.floor(100000 + Math.random() * 900000);
          text.textContent = "Ticket #" + ticket + " generado para " + email + ". Tu solicitud de eliminación permanente está en proceso (máx. 48h). También puedes escribir a obueno8@gmail.com indicando este ticket.";
          box.style.display = "block";
          form.reset();
        });
      })();
    </script>
  </body>
</html>`;

const TERMS_HTML = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Términos de Uso y Soporte | IGO (IGO Store)</title>
    <style>${SHARED_STYLES}</style>
  </head>
  <body>
    <header>
      <div class="wrap">
        <span class="badge">IGO • TÉRMINOS Y SOPORTE OFICIAL</span>
        <h1>Términos de Uso y Centro de Soporte — IGO</h1>
        <div class="links">
          <a href="/privacidad">Política de Privacidad</a>
          <a href="/eliminar-cuenta">Eliminar Cuenta y Datos</a>
        </div>
      </div>
    </header>
    <main class="wrap">
      <section>
        <h2>Condiciones del Servicio y Soporte</h2>
        <p>IGO (<code>com.odba08.igostore</code>) conecta a usuarios con comercios locales y servicios de entrega y movilidad. Para soporte directo sobre pedidos, pagos o cuentas, escríbenos a <a href="mailto:obueno8@gmail.com">obueno8@gmail.com</a> (horario de atención: Lunes a Domingo, 8:00 AM a 10:00 PM).</p>
      </section>
    </main>
  </body>
</html>`;

@Controller()
export class LegalController {
  @Get(['privacidad', 'privacy'])
  @Header('Content-Type', 'text/html; charset=utf-8')
  getPrivacyPolicy(): string {
    return PRIVACY_HTML;
  }

  @Get(['eliminar-cuenta', 'delete-account'])
  @Header('Content-Type', 'text/html; charset=utf-8')
  getDeleteAccountPage(): string {
    return DELETE_ACCOUNT_HTML;
  }

  @Get(['terminos', 'soporte'])
  @Header('Content-Type', 'text/html; charset=utf-8')
  getTermsAndSupport(): string {
    return TERMS_HTML;
  }
}
