import { format } from 'date-fns'
import { notify } from '../lib/notify'

// Bibliotecas pesadas (PDF ~350 KB, Excel ~400 KB) são carregadas só
// quando o usuário realmente exporta algo, deixando as páginas mais leves.
async function loadPdf() {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ])
  return { jsPDF, autoTable }
}

const loadXlsx = () => import('xlsx')

// Envolve a exportação para avisar o usuário se algo falhar
// (ex.: sem internet para baixar a biblioteca).
const safe = (fn, label) => async (...args) => {
  try {
    return await fn(...args)
  } catch (err) {
    console.error(`Erro ao ${label}:`, err)
    notify.error(`Não foi possível ${label}. Verifique sua conexão e tente novamente.`)
  }
}

export const exportPlayersPDF = safe(async (players, title = 'Plantel') => {
  const { jsPDF, autoTable } = await loadPdf()
  const doc = new jsPDF()
  doc.setFontSize(16)
  doc.text(title, 14, 18)
  doc.setFontSize(10)
  doc.text(`Gerado em ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 14, 26)
  autoTable(doc, {
    startY: 32,
    head: [['Nome', 'Nasc.', 'Posição', 'Pé', 'Aval.', 'Situação', 'Inscrição', 'Indicado por']],
    body: (players || []).map((p) => [
      p.name, p.birth_date, p.primary_position, p.dominant_foot,
      p.technical_rating, p.status, p.is_registered ? 'Inscrito' : 'Não inscrito',
      p.indicated_by || '-',
    ]),
    styles: { fontSize: 7 },
  })
  doc.save(`${title.replace(/\s+/g, '_').toLowerCase()}.pdf`)
}, 'gerar o PDF')

export const exportLineupPDF = safe(async (lineup, slots, playersMap = {}) => {
  const { jsPDF, autoTable } = await loadPdf()
  const doc = new jsPDF()
  doc.setFontSize(16)
  doc.text(`Escalação: ${lineup.name}`, 14, 18)
  doc.setFontSize(11)
  doc.text(`Formação: ${lineup.formation}`, 14, 26)

  const field = (slots || []).filter((s) => !s.is_bench)
  const reserves = (slots || []).filter((s) => s.slot_key?.startsWith('RESERVE_'))
  const bench = (slots || []).filter((s) => s.is_bench && !s.slot_key?.startsWith('RESERVE_'))

  autoTable(doc, {
    startY: 34,
    head: [['Slot', 'Jogador', 'Posição', 'Situação']],
    body: field.map((s) => {
      const p = s.player || playersMap[s.player_id]
      return [s.slot_key, p?.name || '-', p?.primary_position || '-', p?.status || '-']
    }),
  })

  if (reserves.length) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 10,
      head: [['Reserva da posição', 'Jogador', 'Posição']],
      body: reserves.map((s) => {
        const p = s.player || playersMap[s.player_id]
        return [s.slot_key.replace('RESERVE_', ''), p?.name || '-', p?.primary_position || '-']
      }),
    })
  }

  if (bench.length) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 10,
      head: [['Banco', 'Jogador']],
      body: bench.map((s) => {
        const p = s.player || playersMap[s.player_id]
        return [s.slot_key, p?.name || '-']
      }),
    })
  }
  doc.save(`escalacao_${lineup.name.replace(/\s+/g, '_').toLowerCase()}.pdf`)
}, 'gerar o PDF da escalação')

export const exportPlayersExcel = safe(async (players, filename = 'plantel.xlsx') => {
  const XLSX = await loadXlsx()
  const rows = (players || []).map((p) => ({
    Nome: p.name,
    'Data de nascimento': p.birth_date,
    'Posição principal': p.primary_position,
    'Pé dominante': p.dominant_foot,
    Avaliação: p.technical_rating,
    Situação: p.status,
    Inscrito: p.is_registered ? 'Sim' : 'Não',
    'Posições secundárias': (p.secondary_positions || []).join(', '),
    'Indicado por': p.indicated_by || '',
  }))
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Plantel')
  XLSX.writeFile(wb, filename)
}, 'exportar o Excel')

export const downloadPlayerTemplate = safe(async () => {
  const XLSX = await loadXlsx()
  const rows = [{
    Nome: 'Exemplo',
    'Data de nascimento': '2012-01-15',
    'Posição principal': 'Meia',
    'Pé dominante': 'Direito',
    Avaliação: 'C',
    Situação: 'No clube',
    Inscrito: 'Sim',
    'Posições secundárias': 'Volante',
    'Indicado por': '',
  }]
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Plantel')
  XLSX.writeFile(wb, 'modelo_importacao_plantel.xlsx')
}, 'baixar o modelo')

const LEVEL_TXT = { verde: 'Adequado', amarelo: 'Atenção', vermelho: 'Crítico' }

/** Relatório multidisciplinar individual (formato do documento do sócio). */
export const exportAthleteReportPDF = safe(async ({ player, plantel, dims, insight, lines = [] }) => {
  const { jsPDF, autoTable } = await loadPdf()
  const doc = new jsPDF()
  doc.setFillColor(255, 90, 0); doc.rect(0, 0, 210, 4, 'F')
  doc.setFontSize(17); doc.text(`Relatório multidisciplinar — ${player.name}`, 14, 18)
  doc.setFontSize(10); doc.setTextColor(110)
  doc.text(`${plantel?.name || ''} · ${player.primary_position} · gerado em ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 14, 25)
  doc.setTextColor(0)
  autoTable(doc, { startY: 31, head: [['Dimensão', 'Status', 'Detalhe']], body: dims.map((d) => [d.label, d.level ? LEVEL_TXT[d.level] : 'Sem dado', d.detail]), styles: { fontSize: 9 }, headStyles: { fillColor: [30, 30, 30] } })
  let y = doc.lastAutoTable.finalY + 8
  doc.setFontSize(11); doc.text('Síntese', 14, y)
  doc.setFontSize(9.5); doc.text(doc.splitTextToSize(insight, 182), 14, y + 6)
  y += 18
  if (lines.length) autoTable(doc, { startY: y, head: [['Departamento', 'Último registro']], body: lines, styles: { fontSize: 9 }, headStyles: { fillColor: [30, 30, 30] } })
  doc.setFontSize(7.5); doc.setTextColor(120)
  doc.text('Documento confidencial. Gerado a partir dos dados acessíveis ao emissor. Não substitui avaliação médica, fisioterapêutica ou nutricional.', 14, 287)
  doc.save(`relatorio_${player.name.replace(/\s+/g, '_').toLowerCase()}.pdf`)
}, 'gerar o relatório do atleta')

/** Relatório do dia: prontidão do elenco + alertas. */
export const exportSquadDailyPDF = safe(async ({ plantel, rows, alerts }) => {
  const { jsPDF, autoTable } = await loadPdf()
  const doc = new jsPDF({ orientation: 'landscape' })
  doc.setFillColor(255, 90, 0); doc.rect(0, 0, 297, 4, 'F')
  doc.setFontSize(16); doc.text(`Prontidão do elenco — ${plantel?.name || ''}`, 14, 17)
  doc.setFontSize(9); doc.setTextColor(110); doc.text(format(new Date(), 'dd/MM/yyyy HH:mm'), 14, 23); doc.setTextColor(0)
  autoTable(doc, { startY: 28, head: [['Atleta', 'Posição', 'Disponibilidade', 'Recuperação', 'Sono (h)', 'ACWR', 'Alertas']], body: rows, styles: { fontSize: 8.5 }, headStyles: { fillColor: [30, 30, 30] } })
  if (alerts.length) autoTable(doc, { startY: doc.lastAutoTable.finalY + 8, head: [['Severidade', 'Alerta', 'Mensagem']], body: alerts, styles: { fontSize: 8 }, headStyles: { fillColor: [30, 30, 30] } })
  doc.save(`prontidao_${(plantel?.name || 'elenco').toLowerCase().replace(/\s+/g, '_')}_${format(new Date(), 'yyyyMMdd')}.pdf`)
}, 'gerar o relatório do dia')
