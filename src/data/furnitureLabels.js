/** Nombres de los muebles para la interfaz. */
export const FURNITURE_LABELS = {
  fridge: 'Refrigerador',
  shelf: 'Estante',
  wall_shelf: 'Repisa',
  snack_rack: 'Estante de papitas y dulces',
  produce_stand: 'Canastas',
  trash_bin: 'Bote de basura',
  counter: 'Mostrador',
  back_counter: 'Mueble de preparación',
  computer_desk: 'Computadora',
};

/** "Estante 3": nombre del mueble con su número entre los de su tipo. */
export function furnitureName(furniture, id) {
  const item = furniture.items.get(id);
  if (!item) return '';
  const n = [...furniture.items.values()].filter((it) => it.type === item.type).findIndex((it) => it.id === id) + 1;
  return `${FURNITURE_LABELS[item.type] ?? item.type} ${n}`;
}
