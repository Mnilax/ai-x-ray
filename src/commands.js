import { $, icon, modal, cancel } from './common.js'
export function setupCommands(show, current) {
  const popup = $('#launcher'),
    field = $('#search-field'),
    input = $('#demo-search')
  const run = (mode, id) => () => {
    if (current() !== mode) show(mode)
    if (id) $('#' + id)?.click()
  }
  const actions = {
    'Inspect files': run('files'),
    'Batch review': run('files', 'batch'),
    'Review video trace': run('video'),
    'Audit agent logs': run('agents'),
    'Export summary card': () => $('#card').click(),
    'Find text in document': run('files', 'find'),
    'Compare processing profiles': run('files', 'compareProfiles'),
    'Create fix pack': run('files', 'fix'),
    'Open a document': run('files', 'open'),
    'Open a video log': run('video', 'log'),
    'Open an agent log': run('agents', 'agentFile'),
    'Clear session': () => $('#clear').click(),
    'About AI X-Ray': () => $('#help').click(),
  }
  $('#search-help').textContent = 'Use arrow keys and Enter to choose an action.'
  $('#search-options').setAttribute('aria-label', 'Available actions')
  $('#search-field label').textContent = 'Find an action'
  $('#launcher .example-note').remove()
  const ctrl = MatteSearchInput.mount(field, { items: Object.keys(actions) })
  const exec = (value) => {
    popup.close()
    actions[value]()
  }
  field.addEventListener('searchselect', (e) => exec(e.detail.value))
  input.addEventListener('input', () => {
    const found = $('#search-options').children.length
    if (!found) $('#search-help').textContent = 'No matching actions.'
    else if (found === 1) $('#search-help').textContent = 'One match. Press Enter to open.'
  })
  input.addEventListener('keydown', (e) => {
    if (
      e.key === 'Enter' &&
      popup.open &&
      ctrl.isOpen &&
      !e.isComposing &&
      $('#search-options').firstChild
    )
      exec($('#search-options').firstChild.textContent)
  })
  $('#exitCommands').innerHTML = icon('X')
  $('#exitCommands').onclick = () => popup.close()
  $('#commands').innerHTML = icon('Search', 18) + '<kbd>Ctrl K</kbd>'
  $('#commands').onclick = () => {
    ctrl.reset()
    popup.showModal()
    input.focus()
  }
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !$('#modal').open) {
      e.preventDefault()
      if (popup.open) popup.close()
      else $('#commands').click()
    }
  })
  $('#clear').innerHTML = icon('Trash2', 17)
  $('#clear').onclick = () => {
    modal(
      'Clear this session?',
      '<p>Remove documents, repair packs, video and agent logs from this tab and reload the sample. Saved downloads stay on your device.</p><button class="primary" id="resetSession">Clear local data</button>',
    )
    $('#resetSession').onclick = () => {
      cancel()
      location.reload()
    }
  }
}
