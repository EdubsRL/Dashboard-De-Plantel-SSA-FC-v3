"""Converte a pasta de CSVs do Baianão (csv/) + a planilha .xlsx em src/data/baianao2027.json.
Uso: python3 scripts/baianao_to_json.py /caminho/Baianao_2027_Squadia
"""
import csv, json, re, sys
from pathlib import Path
import openpyxl

base = Path(sys.argv[1]); D = base / 'csv'
TEXT = {'nome','time','adversario','mandante','visitante','competicao','fase','data_brt','data_hora_brt','nascimento','contrato_ate','pe','nacionalidade','mando','adv_competicao','adv_destaques_2026','penaltis','player_id','event_id','time_id','mandante_id','visitante_id'}
def num(v):
    if v in (None, ''): return None
    if v in ('True', 'False'): return v == 'True'
    try:
        f = float(v); return int(f) if f.is_integer() else round(f, 3)
    except ValueError: return v
def rows(f): return [{k: (v or None) if k in TEXT else num(v) for k, v in r.items()} for r in csv.DictReader(open(D / f, encoding='utf-8-sig'))]
wb = openpyxl.load_workbook(next(base.glob('*.xlsx')), read_only=True)
it = wb['SSA_Historico_2026'].iter_rows(values_only=True); hdr = next(it)
hist = [{k: (str(v) if k == 'event_id' else v) for k, v in zip(hdr, r)} for r in it]
data = {
  'meta': {
    'fonte': 'Sofascore — planilha fornecida pelo clube (dados baixados em 09/12/2026)',
    'observacoes': [
      'Série B baiana 2026 só tem placares (sem estatísticas nem escalações).',
      'O SSA FC não tem elenco cadastrado na fonte; alguns clubes do interior estão desatualizados.',
      'Atlético Alagoinhas e Bahia de Feira (rebaixados) foram removidos das abas de jogadores e estatísticas.',
      'amostra_ok = jogadores com 270+ minutos.',
    ],
  },
  'calendario': rows('calendario_2027.csv'), 'ssaAdversarios': rows('ssa_adversarios_2027.csv'), 'ssaHistorico': hist,
  'resumoTimes': rows('resumo_times_2026.csv'), 'statsPorJogo': rows('stats_por_jogo_2026.csv'),
  'jogadores': rows('jogadores_2026.csv'), 'elencos': rows('elencos.csv'), 'resultados': rows('resultados_2026.csv'),
}
out = Path(__file__).resolve().parent.parent / 'src/data/baianao2027.json'
out.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
print('ok', out, {k: len(v) for k, v in data.items() if isinstance(v, list)})
