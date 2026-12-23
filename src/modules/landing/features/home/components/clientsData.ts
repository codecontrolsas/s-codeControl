export interface Client {
  name: string;
  /** Archivo dentro de `public/clientes`. */
  logo: string;
  /** Medidas propias del archivo (en un SVG, las de su viewBox). */
  width: number;
  height: number;
  /**
   * Ancho en pantalla, en px. Se ajusta logo por logo para que todos pesen parecido:
   * con el mismo alto, uno apaisado se ve gigante al lado de uno compacto.
   */
  displayWidth: number;
}

/**
 * Clientes que se muestran en la landing, en este orden. Para sumar uno alcanza con dejar su logo
 * en `public/clientes` (versión para fondo blanco, sin márgenes) y agregarlo acá: la grilla se acomoda sola.
 */
export const clients: Client[] = [
  { name: 'Grupo Horizonte', logo: 'grupo-horizonte.webp', width: 248, height: 116, displayWidth: 148 },
  { name: 'EcoKit', logo: 'ecokit.webp', width: 480, height: 126, displayWidth: 184 },
  { name: 'Transporte SP', logo: 'transporte-sp.webp', width: 480, height: 228, displayWidth: 172 },
  { name: 'Grúas Meyro', logo: 'gruas-meyro.svg', width: 546, height: 34, displayWidth: 228 },
  { name: 'Consultora Pérez Marzo', logo: 'perez-marzo.svg', width: 3449, height: 1128, displayWidth: 208 },
  { name: 'Nahuel Servicios', logo: 'nahuel.svg', width: 1200, height: 560, displayWidth: 150 },
  { name: 'Sinergia Ambiental', logo: 'sinergia.webp', width: 480, height: 166, displayWidth: 176 },
];
