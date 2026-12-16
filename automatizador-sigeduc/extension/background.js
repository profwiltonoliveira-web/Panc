/*
 * Automatizador SIGEduc — service worker.
 * Única responsabilidade: abrir o painel lateral ao clicar no ícone.
 * Nenhum dado é enviado para fora do navegador.
 */
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});
chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});
