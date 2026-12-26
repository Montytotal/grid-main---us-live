// Touchscreens have no persistent pointer. Delegate so rebuilt comparison bars work too.
(() => {
  let selected = null

  function clearSelection() {
    selected?.classList.remove('is-tapped')
    selected = null
  }

  document.addEventListener('pointerup', event => {
    clearSelection()
    if (event.pointerType === 'touch') {
      selected = event.target.closest('.mix-bar > span')
      selected?.classList.add('is-tapped')
    }
  })
  document.addEventListener('pointerover', event => {
    if (selected && event.pointerType === 'mouse') clearSelection()
  })
})()
