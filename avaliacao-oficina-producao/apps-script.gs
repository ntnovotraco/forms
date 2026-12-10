/**
 * Recebe as respostas da pesquisa de satisfação da Oficina de Produção de Eventos
 * e grava na planilha onde este script está instalado.
 *
 * Abas criadas automaticamente:
 *   Respostas – uma linha por avaliação, na ordem de chegada
 *   Resumo    – indicadores calculados por fórmula a partir da aba Respostas
 *               (NPS, médias de cada nota, % de expectativas atendidas)
 *   Testes    – envios feitos pela página aberta com ?teste (não entram no Resumo)
 *
 * A coluna "Perfil (NPS)" é calculada aqui: 9–10 Promotor, 7–8 Neutro, 0–6 Detrator.
 */

const COLUNAS = [
  "Protocolo", "Enviado em", "Nome",
  "Recomendação (0–10)", "Perfil (NPS)",
  "Conteúdo (1–5)", "Quem conduziu (1–5)", "Organização (1–5)", "Local e estrutura (1–5)", "Duração e horário (1–5)",
  "Expectativas", "Vai usar na prática", "Participaria de outra",
  "O que mais gostou", "O que poderia ser melhor", "Temas sugeridos", "Comentário", "Autoriza usar o comentário"
];
const ABAS = {
  respostas: { nome: "Respostas", colunas: COLUNAS },
  testes: { nome: "Testes", colunas: COLUNAS }
};

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const d = JSON.parse(e.postData.contents);
    const teste = d.teste === true;
    const agora = new Date();

    const nps = nota(d.nps, 0, 10);
    if (nps === "") return json({ ok: false, erro: "nota de recomendação inválida" });
    const perfil = nps >= 9 ? "Promotor" : nps >= 7 ? "Neutro" : "Detrator";

    const protocolo = (teste ? "TESTE-" : "AV-") + Utilities.formatDate(agora, "America/Fortaleza", "yyMMdd-HHmmss") + "-" + Math.floor(Math.random() * 900 + 100);
    const enviadoEm = Utilities.formatDate(agora, "America/Fortaleza", "dd/MM/yyyy HH:mm:ss");

    aba(teste ? ABAS.testes : ABAS.respostas).appendRow([
      protocolo, enviadoEm, d.nome,
      nps, perfil,
      nota(d.conteudo, 1, 5), nota(d.didatica, 1, 5), nota(d.organizacao, 1, 5), nota(d.local, 1, 5), nota(d.duracao, 1, 5),
      d.expectativas, d.pratica, d.outra,
      d.gostou, d.melhorar, d.temas, d.comentario, d.depoimento
    ].map(seguro));

    if (!teste) resumo();
    return json({ ok: true, protocolo });
  } catch (err) {
    return json({ ok: false, erro: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Abrir a URL no navegador serve para conferir se está no ar.
function doGet() {
  return json({ ok: true, status: "Pesquisa de satisfação da Oficina de Produção no ar" });
}

function aba(def) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(def.nome);
  if (!sh) {
    sh = ss.insertSheet(def.nome);
    sh.appendRow(def.colunas);
    sh.getRange(1, 1, 1, def.colunas.length).setFontWeight("bold").setBackground("#e9eff8");
    sh.setFrozenRows(1);
  }
  return sh;
}

// Cria a aba Resumo uma única vez. As fórmulas leem a aba Respostas e se atualizam sozinhas.
function resumo() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (ss.getSheetByName("Resumo")) return;
  const sh = ss.insertSheet("Resumo", 0);
  const R = "Respostas!";
  const media = col => `=IFERROR(ROUND(AVERAGE(${R}${col}2:${col}),1),"")`;
  const linhas = [
    ["Indicador", "Valor", "Como ler"],
    ["Respostas recebidas", `=COUNTA(${R}A2:A)`, ""],
    ["NPS", `=IF(B2=0,"",ROUND((COUNTIF(${R}E2:E,"Promotor")-COUNTIF(${R}E2:E,"Detrator"))/B2*100,0))`, "De –100 a 100: % de notas 9–10 menos % de notas 0–6. Acima de 50 é muito bom; acima de 75, excelente."],
    ["Promotores (9–10)", `=COUNTIF(${R}E2:E,"Promotor")`, ""],
    ["Neutros (7–8)", `=COUNTIF(${R}E2:E,"Neutro")`, ""],
    ["Detratores (0–6)", `=COUNTIF(${R}E2:E,"Detrator")`, ""],
    ["Média da recomendação (0–10)", media("D"), ""],
    ["Média · Conteúdo (1–5)", media("F"), ""],
    ["Média · Quem conduziu (1–5)", media("G"), ""],
    ["Média · Organização (1–5)", media("H"), ""],
    ["Média · Local e estrutura (1–5)", media("I"), ""],
    ["Média · Duração e horário (1–5)", media("J"), ""],
    ["Superou ou atendeu às expectativas", `=IF(B2=0,"",(COUNTIF(${R}K2:K,"Superou")+COUNTIF(${R}K2:K,"Atendeu"))/B2)`, "% das respostas"],
    ["Participaria de outra oficina", `=IF(B2=0,"",COUNTIF(${R}M2:M,"Sim")/B2)`, "% das respostas que disseram Sim"]
  ];
  sh.getRange(1, 1, linhas.length, 1).setValues(linhas.map(l => [l[0]]));
  sh.getRange(1, 3, linhas.length, 1).setValues(linhas.map(l => [l[2]]));
  sh.getRange("B1").setValue("Valor");
  // Em planilhas em português (e outros idiomas com vírgula decimal) o separador das fórmulas é ";".
  // As fórmulas acima não têm vírgula dentro de textos, então a troca é segura.
  const sep = /^(en|ja|zh|ko|th|he|iw)/.test(ss.getSpreadsheetLocale()) ? "," : ";";
  sh.getRange(2, 2, linhas.length - 1, 1).setFormulas(linhas.slice(1).map(l => [l[1].replace(/,/g, sep)]));
  sh.getRange(linhas.length - 1, 2, 2, 1).setNumberFormat("0%");
  sh.getRange(1, 1, 1, 3).setFontWeight("bold").setBackground("#e9eff8");
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 260);
  sh.setColumnWidth(3, 480);
}

// Converte a nota para número dentro da faixa; fora dela, deixa em branco.
function nota(v, min, max) {
  const n = Number(v);
  return v !== "" && v !== null && v !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : "";
}

// Impede que textos começando com = + - @ virem fórmulas na planilha.
function seguro(v) {
  if (typeof v !== "string") return v === undefined || v === null ? "" : v;
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
