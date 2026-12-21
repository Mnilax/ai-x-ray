import { icon, esc } from './common.js'

export function metrics(items) {
  return (
    '<div class="metrics">' +
    items
      .map(({ label, value, hint, icon: name, tone, action }, i) => {
        const tag = action ? 'button' : 'div'
        if (String(value) === '1' && label !== 'With visuals' && label.endsWith('s'))
          label = label.slice(0, -1)
        return `<${tag} class="metric ${tone || 'blue'}" style="--step:${i}" ${action ? 'data-metric="' + esc(action) + '"' : ''}>
 <span class="meterIcon">${icon(name, 22)}</span><span class="meterText"><span class="meterLabel">${esc(label)}</span><strong>${esc(value)}</strong>${hint ? '<small>' + esc(hint) + '</small>' : ''}</span>
 ${action ? icon('ChevronRight', 16) : ''}</${tag}>`
      })
      .join('') +
    '</div>'
  )
}
