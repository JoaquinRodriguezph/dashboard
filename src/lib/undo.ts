// "Undo" toasts. Any section can call showUndo(); <UndoToast> (mounted once in
// App) draws it, so the toast stays put even if the section re-renders.

export interface UndoOffer {
  text: string
  onUndo: () => void
}

type Listener = (offer: UndoOffer) => void
const listeners = new Set<Listener>()

export function onUndoOffer(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Shows "text  [Undo]" for a few seconds. A new one replaces the one showing. */
export function showUndo(text: string, onUndo: () => void): void {
  listeners.forEach((l) => l({ text, onUndo }))
}
