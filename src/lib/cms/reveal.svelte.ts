/**
 * The card the site's preview asked to open («Editar en la web»): the editor page sets it, and the
 * CardBody with that id opens its form. Cards are mounted by ProseMirror outside the page's tree,
 * so this is shared module state rather than a prop. `n` changes on every ask, so the same card can
 * be asked for twice.
 */
export const cardToOpen = $state({ id: "", n: 0 });

export function openCard(id: string) {
  cardToOpen.id = id;
  cardToOpen.n += 1;
}
