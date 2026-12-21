interface AppRelease { version: string; date: string; title: string; items: string[] }
interface AppReleaseManifest { version: string; changelog: AppRelease[] }
interface AppVersionPolicy {
  APP_VERSION: string; CHANGELOG: AppRelease[]; CHECK_INTERVAL_MS: number;
  getDisplayRelease(release: AppRelease): AppRelease;
  compareVersions(a: string, b: string): number;
  getUnseenReleases(lastSeen: string | null, changelog?: AppRelease[]): AppRelease[];
  shouldPromptForUpdate(input: { hasController: boolean; currentVersion: string; availableVersion: string; lastPromptedVersion?: string | null }): boolean;
  shouldCheckForUpdate(input: { now: number; lastCheckedAt: number; online?: boolean }): boolean;
  getReleaseErrors(previous: AppReleaseManifest | null, current: AppReleaseManifest, runtimeChanged: boolean): string[];
  isReleaseManifest(value: unknown): value is AppReleaseManifest;
}

(function exposeAppVersion(root: any, factory: () => AppVersionPolicy) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.MiniAppVersion = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // BEGIN VERSION POLICY
  const APP_VERSION = '2.24.2';
  const CHANGELOG: AppRelease[] = [
    { version: '2.24.2', date: '2026-12-17', title: 'Acceso con Google más ligero', items: ['Mini utiliza los componentes modulares de Firebase para el acceso con Google y mantiene tus sesiones y registros locales.', 'La importación de fotos de empleados utiliza una conexión protegida y requiere iniciar sesión; puedes seguir agregando empleados manualmente.'] },
    { version: '2.24.1', date: '2026-12-17', title: 'Inicio de sesión con Google actualizado', items: ['Actualizamos el componente de acceso con Google para incorporar las correcciones recientes de Firebase.', 'Si falla temporalmente la preparación de la sesión local, puedes volver a intentar el acceso sin perder tus registros.'] },
    { version: '2.24.0', date: '2026-12-17', title: 'Tu cuenta y tus obras en la cabecera', items: ['La cabecera muestra tu foto de Google, permite elegir entre obras autorizadas y reúne avisos de personal y asistencia disponibles.', 'La nube permite abrir Conexiones desde las demás pantallas.'] },
    { version: '2.23.0', date: '2026-12-16', title: 'Nueva cabecera de Asistencia', items: ['Consulta la obra, los avisos y tu cuenta desde la cabecera. La nube y el acceso a Conexiones también están disponibles en modo local.'] },
    { version: '2.22.0', date: '2026-12-16', title: 'Revisión de fichas coincidentes', items: ['Compara el personal de Mini y de la obra antes de vincular una ficha. Puedes omitirla o cambiar tu decisión antes de aplicar.', 'Mini protege las fichas ya vinculadas y pide revisar de nuevo si el personal cambió.'] },
    { version: '2.21.0', date: '2026-12-16', title: 'Intercambio desde la nube', items: ['Toca la nube para consultar tu obra, subir asistencia o descargar personal.', 'En Conexiones puedes elegir los días y revisarlos antes de enviar. Mini avisa cuando Revisiones confirma la recepción de todos los días.'] },
    { version: '2.20.0', date: '2026-12-15', title: 'Envío de asistencias por período', items: ['En Conexiones puedes elegir hasta 31 días y revisar las personas y horas de cada fecha antes de enviar a Revisiones.', 'Consulta qué días se recibieron y reintenta los pendientes. Los días sin presentes se omiten.'] },
    { version: '2.19.10', date: '2026-12-15', title: 'Personal y asistencia completos con Revisiones', items: ['Se corrige la revisión del personal recibido desde Revisiones para aceptar todos los puestos y el sueldo autorizado sin errores.', 'Al enviar la asistencia diaria a Revisiones ahora viajan también el puesto del día, el sueldo y el personal nuevo agregado en obra.'] },
    { version: '2.19.9', date: '2026-12-15', title: 'Corrección al recibir personal desde Revisiones', items: ['Se corrige un error al revisar el personal recibido desde Revisiones para que se aplique sin rechazar campos adicionales del calendario.'] },
    { version: '2.19.8', date: '2026-12-15', title: 'Escáner de código QR para unirte a una obra', items: ['En Conexiones ahora puedes pulsar Escanear código QR para usar la cámara directamente y pedir acceso a tu obra sin escribir ni pegar enlaces.'] },
    { version: '2.19.7', date: '2026-12-15', title: 'Revisiones y Supabase visibles al abrir Conexiones', items: ['Al abrir Conexiones ahora ves de inmediato la tarjeta de Revisiones y Supabase para iniciar sesión con Google, unirte con QR o enlace, recibir personal y enviar la asistencia diaria.'] },
    { version: '2.19.6', date: '2026-12-15', title: 'Conexiones más claras y apertura directa desde invitaciones', items: ['Al abrir un enlace o código QR de invitación, Mini abre directamente la pantalla de conexión con tu obra lista para solicitar acceso.', 'Se simplificó la pantalla de Conexiones eliminando controles antiguos que ya no se usan.'] },
    { version: '2.19.5', date: '2026-12-15', title: 'Unirse a una obra con enlace o código de invitación', items: ['En Conexiones ahora puedes pegar un enlace o código de invitación del administrador (o abrir el enlace directamente) para pedir acceso como encargado de la obra.'] },
    { version: '2.19.4', date: '2026-12-15', title: 'Sincronización con Supabase (personal y asistencia)', items: ['Desde Conexiones ahora puedes recibir el personal actualizado desde Supabase y enviar la asistencia diaria directamente a la obra donde tengas alta como encargado de Mini.'] },
    { version: '2.19.3', date: '2026-11-30', title: 'Ajustes organizados y reportes de asistencia', items: ['Encuentra respaldo, almacenamiento y ayuda en categorías de Más, con accesos directos a Conexiones y Reportes.', 'Consulta una vista previa plegable por resumen o semana y elige el período y las personas antes de exportar.', 'Descarga PDF, Excel o CSV, incluso sin conexión. En un navegador compatible, comparte PDF o CSV desde las opciones del archivo.', 'Comida conserva sus accesos y el tutorial Liberar espacio muestra la nueva ruta de ajustes.'] },
    { version: '2.19.2', date: '2026-11-19', title: 'Respaldos con revisión y confirmación', items: ['Antes de restaurar un archivo puedes ver qué incluye y descargar una copia de tus datos actuales.', 'Puedes restaurar un archivo con datos de Comida aunque no tenga personal ni asistencia. Usa el archivo .json para llevar los pedidos, pagos y cierres a otro Mini.', 'Mini confirma la restauración después de guardar la asistencia. Si falla, puedes reintentar desde la misma pantalla.'] },
    { version: '2.19.1', date: '2026-11-19', title: 'Calendario y ventas de Comida', items: ['Toca la fecha arriba en Pedidos para elegir un día. Antes del primer cierre puedes cargar pedidos previos a tu primer uso de Comida.', 'Edita el precio de cada plato histórico en el período abierto y revisa los saldos a favor en Cuenta.', 'Explora las ventas por día o semana. Clientes se muestran en naranja y Personal en azul. El cierre incluye todas las obras.', 'Los pedidos guardados en distintas pestañas se conservan y Cocina avisa cuando cambian las notas enviadas.', 'Mini verifica el guardado de Comida al restaurar un archivo de respaldo.', 'Desde Empleados, toca el icono de Comida para pausar o reactivar sus pedidos.', 'El fondo cálido, los números en naranja y los títulos centrados facilitan reconocer cada pantalla.'] },
    { version: '2.19.0', date: '2026-11-18', title: 'Listas y calendario de Comida', items: ['Empleados y clientes aparecen en orden numérico.', 'Toca el número de la tarjeta para ver los pedidos en un calendario mensual.', 'Pausa y reactiva personas en Comida sin perder sus pedidos ni su saldo.'] },
    { version: '2.18.0', date: '2026-11-16', title: 'Nueva sección Comida', items: ['Elige Comida o Reportes para el espacio de la barra; puedes cambiarlo en Más.', 'Anota quién pide cada día y envía el pedido a la cocina por WhatsApp.', 'Registra platos, compras de insumos y pagos, y cierra el período cuando termines de cobrar.'] },
    { version: '2.17.12', date: '2026-10-27', title: 'Actualizaciones a tu ritmo', items: ['La nueva versión se prepara en segundo plano y espera tu confirmación para guardar y reiniciar.', 'Sigue la descarga y la instalación con animaciones; puedes reintentar si la conexión falla.', 'Reparar interfaz renueva la aplicación y conserva tus datos y archivos.'] },
    { version: '2.17.11', date: '2026-10-26', title: 'Confirmación de actualización más confiable', items: ['Si el navegador abre una copia anterior durante la actualización, conservamos la confirmación para cuando se abra la versión nueva.', 'Tus datos se conservan y puedes seguir trabajando después de la confirmación.'] },
    { version: '2.17.10', date: '2026-10-23', title: 'Actualiza y vuelve a tu trabajo', items: ['Al terminar de actualizar verás una confirmación y podrás seguir trabajando sin aceptar otro aviso.', 'Las novedades explican de forma sencilla qué puedes hacer y qué ha mejorado.'] },
    { version: '2.17.9', date: '2026-10-22', title: 'Personal recibido de SA', items: ['Revisa en Conexiones el personal recibido de SA antes de aplicarlo.', 'Descarta pendientes sin cambiar el personal ya guardado.', 'Consulta los pendientes actualizados con controles legibles en pantallas móviles.'] },
    { version: '2.17.8', date: '2026-10-21', title: 'Actualizar ahora renueva la aplicación', items: ['El botón Actualizar ahora descarga los archivos nuevos y reinicia la aplicación conservando tus datos.', 'La actualización muestra su progreso y permite reintentar si falla la conexión.'] },
    { version: '2.17.7', date: '2026-10-21', title: 'Conexiones más claras', items: ['Un solo botón Vincular: eliges SA por internet, SA directo u otro Mini.', 'La cabecera tiene un solo acceso a tu cuenta y los títulos son los mismos en todas las pantallas.', 'Respaldos, vínculos y cuenta usan los mismos nombres y el mismo estilo.', 'Si Google no está disponible, la cuenta lo explica sin un botón inactivo.'] },
    {"version": "2.17.6", "date": "2026-10-21", "title": "Actualizaciones y novedades confiables", "items": ["Vuelve a recibir avisos de actualización con las novedades de cada entrega.", "Envía el salario diario y el puesto de cada día junto con la asistencia.", "Las transferencias detenidas informan un error para que puedas reintentarlas."]},
    { version: '2.17.5', date: '2026-10-20', title: 'Novedades y actualizaciones a tu ritmo', items: ['Consulta las mejoras de cada versión desde Ajustes.', 'Elige cuándo actualizar sin interrumpir tu trabajo.', 'Busca actualizaciones y revisa sus novedades antes de instalarlas.'] },
    { version: '2.17.4', date: '2026-10-19', title: 'Conexiones y acceso', items: ['Mejoras al conectar dispositivos y acceder con Google.'] }
  ];
  // Published history stays immutable; these labels clarify older user-facing notes.
  function getDisplayRelease(release: AppRelease): AppRelease {
    if (release.version === '2.17.9') return { ...release, title: 'Lista de empleados recibida', items: ['Revisa y agrega la lista de empleados que recibes de otro equipo.', 'Descarta listas pendientes sin cambiar los empleados ya guardados.', 'Consulta las listas pendientes con botones claros en el celular.'] };
    if (release.version === '2.17.7') return { ...release, title: 'Conexiones más claras', items: ['Un solo botón para conectar con la aplicación de la oficina o con otro compañero.', 'Encuentra tu cuenta en un solo lugar y reconoce las mismas opciones en cada pantalla.', 'Respaldos, conexiones y cuenta ahora tienen nombres y estilos más claros.', 'Si no puedes iniciar sesión con Google, la aplicación te explica qué ocurre.'] };
    return release;
  }
  const CHECK_INTERVAL_MS = 30 * 60 * 1000;
  function validVersion(value: unknown): value is string {
    return typeof value === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
      && value.split('.').every(part => Number.isSafeInteger(Number(part)));
  }
  function compareVersions(a: string, b: string): number {
    if (!validVersion(a) || !validVersion(b)) return 0;
    const left = a.split('.').map(Number), right = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
    return 0;
  }
  function getUnseenReleases(lastSeen: string | null, changelog: AppRelease[] = CHANGELOG): AppRelease[] {
    if (!validVersion(lastSeen)) return [];
    return changelog.filter(release => compareVersions(release.version, lastSeen) > 0)
      .sort((a, b) => compareVersions(b.version, a.version));
  }
  function shouldPromptForUpdate(input: { hasController: boolean; currentVersion: string; availableVersion: string; lastPromptedVersion?: string | null }): boolean {
    return input.hasController && validVersion(input.currentVersion) && validVersion(input.availableVersion)
      && compareVersions(input.availableVersion, input.currentVersion) > 0
      && (!validVersion(input.lastPromptedVersion) || compareVersions(input.availableVersion, input.lastPromptedVersion) > 0);
  }
  function shouldCheckForUpdate(input: { now: number; lastCheckedAt: number; online?: boolean }): boolean {
    return input.online !== false && Number.isFinite(input.now)
      && (!Number.isFinite(input.lastCheckedAt) || input.lastCheckedAt <= 0 || input.now < input.lastCheckedAt || input.now - input.lastCheckedAt >= CHECK_INTERVAL_MS);
  }
  function isReleaseManifest(value: unknown): value is AppReleaseManifest {
    if (!value || typeof value !== 'object') return false;
    const data = value as AppReleaseManifest;
    return validVersion(data.version) && Array.isArray(data.changelog) && data.changelog.length > 0 && data.changelog.length <= 100
      && data.changelog[0]?.version === data.version && data.changelog.every((entry, index) =>
        validVersion(entry?.version) && (index === 0 || compareVersions(data.changelog[index - 1].version, entry.version) > 0)
        && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) && typeof entry.title === 'string' && entry.title.length > 0 && entry.title.length <= 200
        && Array.isArray(entry.items) && entry.items.length > 0 && entry.items.length <= 30
        && entry.items.every(item => typeof item === 'string' && item.length > 0 && item.length <= 500));
  }

  function getReleaseErrors(previous: AppReleaseManifest | null, current: AppReleaseManifest, runtimeChanged: boolean): string[] {
      if (!isReleaseManifest(current) || !current.changelog.every(entry => entry.title.trim() && entry.items.every(item => item.trim())))
          return ['El catálogo debe contener una versión válida y novedades con título e ítems no vacíos.'];
      if (!runtimeChanged || previous === null) return [];
      if (!isReleaseManifest(previous)) return ['No se pudo validar el catálogo de la versión base.'];
      const errors = [];
      if (compareVersions(current.version, previous.version) <= 0)
          errors.push(`Los cambios de la aplicación requieren una versión mayor que ${previous.version}.`);
      if (JSON.stringify(current.changelog[0].items.map(item => item.trim())) === JSON.stringify(previous.changelog[0].items.map(item => item.trim())))
          errors.push('Añade novedades propias de esta entrega; no reutilices las de la versión anterior.');
      if (previous.changelog.some(entry => !current.changelog.some(saved => saved.version === entry.version && JSON.stringify(saved) === JSON.stringify(entry))))
          errors.push('Conserva el historial publicado y añade las novedades arriba.');
      return errors;
  }
  return { APP_VERSION, CHANGELOG, CHECK_INTERVAL_MS, getDisplayRelease, getReleaseErrors, compareVersions, getUnseenReleases, shouldPromptForUpdate, shouldCheckForUpdate, isReleaseManifest };
  // END VERSION POLICY
});
