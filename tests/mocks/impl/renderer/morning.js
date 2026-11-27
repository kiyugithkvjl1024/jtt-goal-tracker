// 【静的検査用の代役】renderer/morning.js。window.api だけを呼ぶ（設計 1.4）。
(async () => {
  const view = await window.api.morningLoad();
  const stalled = document.getElementById('stalled');
  for (const g of view.stalled) {
    const p = document.createElement('p');
    p.textContent = `${g.name}はしばらく記録がありません`;
    stalled.appendChild(p);
  }
})();
