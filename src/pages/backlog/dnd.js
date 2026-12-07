// Dragging a backlog or sprint item between lists. The id travels in the drag data under its own
// type, so a drop zone can tell an item from other dragged content during dragover, when the data
// itself cannot be read yet.
export const ITEM_MIME = 'application/x-dxhub-item'

export function startItemDrag(event, id) {
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData(ITEM_MIME, id)
  event.dataTransfer.setData('text/plain', id)
}

export const isItemDrag = event => [...event.dataTransfer.types].includes(ITEM_MIME)

export const draggedItem = event => event.dataTransfer.getData(ITEM_MIME) || null
