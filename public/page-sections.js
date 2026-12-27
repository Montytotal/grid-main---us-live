// The page links stay in the document. Enhance only the local section list.
(() => {
  const menu = document.querySelector('.section-menu')
  if (!menu || !window.HTMLDialogElement?.prototype.showModal) return

  const links = menu.querySelector('.section-links')
  const trigger = document.createElement('button')
  trigger.type = 'button'
  trigger.className = 'section-trigger'
  trigger.textContent = menu.querySelector('summary').textContent
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.setAttribute('aria-controls', 'page-drawer')
  trigger.setAttribute('aria-expanded', 'false')

  const drawer = document.createElement('dialog')
  drawer.id = 'page-drawer'
  drawer.className = 'page-drawer'
  drawer.setAttribute('aria-labelledby', 'drawer-label drawer-title')
  drawer.innerHTML = `
    <button class="drawer-close" type="button" aria-label="Close sections" autofocus>×</button>
    <p class="drawer-label" id="drawer-label">On this page</p>
    <h2 class="drawer-title" id="drawer-title"></h2>`
  drawer.querySelector('h2').textContent = document.querySelector('main h1').textContent.trim()
  drawer.append(links)
  document.body.append(drawer)
  menu.replaceWith(trigger)

  // Resolve targets when opening since dashboard refreshes replace sections.
  function markCurrent() {
    const header = document.querySelector('.site-masthead').getBoundingClientRect()
    const boundary = Math.max(0, header.bottom) + 36
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2
    let current
    let closest = -Infinity
    for (const link of links.querySelectorAll('a')) {
      link.removeAttribute('aria-current')
      const target = document.getElementById(link.hash.slice(1))
      if (!target?.getClientRects().length) continue
      const { top, bottom } = target.getBoundingClientRect()
      // The final section may be too short to scroll all the way to the top.
      // Also disambiguate paired dashboard panels that share the same row.
      if (link.hash === location.hash && top < innerHeight && bottom > Math.max(0, header.bottom) && (top <= boundary || atEnd)) {
        current = link
        break
      }
      if (top <= boundary && top > closest) {
        closest = top
        current = link
      }
    }
    current?.setAttribute('aria-current', 'location')
  }

  trigger.addEventListener('click', () => {
    markCurrent()
    drawer.showModal()
    drawer.scrollTop = 0
    trigger.setAttribute('aria-expanded', 'true')
  })
  drawer.addEventListener('close', () => trigger.setAttribute('aria-expanded', 'false'))
  drawer.querySelector('button').addEventListener('click', () => drawer.close())
  drawer.addEventListener('click', event => {
    if (event.target === drawer && event.clientX >= drawer.getBoundingClientRect().right) drawer.close()
  })

  links.addEventListener('click', event => {
    const link = event.target.closest('a')
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    drawer.close()
    if (link.hash === '#top') return

    const target = document.getElementById(link.hash.slice(1))
    if (!target) return
    // Use the existing tab action to preserve the selected comparison and URL.
    const tab = document.querySelector('[role="tab"][aria-controls="' + target.id + '"]')
    if (tab && !tab.closest('[hidden]')) {
      event.preventDefault()
      tab.click()
      tab.focus({ preventScroll: true })
      tab.closest('[role="tablist"]').scrollIntoView()
      return
    }
    // Leave fragment navigation and Back to the browser. Move keyboard focus
    // after hashchange handlers have revealed any previously hidden panel.
    requestAnimationFrame(() => {
      if (!target.hasAttribute('tabindex')) target.tabIndex = -1
      target.focus({ preventScroll: true })
    })
  })
})()
