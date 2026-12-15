/** One in-app notice (backend NotificationDto). */
export interface AppNotification {
  id: string;
  /** Module that emitted it, e.g. 'soporte-it'. */
  module: string;
  /** Event kind inside the module, e.g. 'incidente.creado'. */
  kind: string;
  title: string;
  body: string | null;
  /** App route opened on click, e.g. '/soporte-it/incidentes/<id>'. */
  link: string;
  readAt: string | null;
  createdAt: string;
}
