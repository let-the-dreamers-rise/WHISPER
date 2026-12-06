// Shared styles for the app pages (markets, portfolio, hedge, results, calendar, developers, how).
export const APP_CSS = `
.page{max-width:1240px;margin:0 auto;padding:40px 24px 0;position:relative;z-index:1}
.phead{display:flex;justify-content:space-between;align-items:end;gap:20px;flex-wrap:wrap;margin-bottom:26px}
.phead h1{font-family:var(--display);font-size:clamp(36px,5vw,64px);line-height:.95;letter-spacing:-.035em;font-weight:600;margin:6px 0 0}
.phead p{max-width:440px;margin:0;color:var(--muted);font-size:15px}
.tabs{display:flex;gap:6px;flex-wrap:wrap}
.tabs button{all:unset;cursor:pointer;font-size:13px;font-weight:500;padding:8px 14px;border-radius:999px;border:1px solid var(--line);color:var(--muted);transition:all .25s var(--ease)}
.tabs button:hover{color:var(--text);border-color:var(--line-2)}
.tabs button.on{background:var(--text);color:var(--bg);border-color:var(--text)}
.tools{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:18px}
.search{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:9px 16px;color:var(--text);font:inherit;font-size:14px;min-width:220px;outline:none}
.search:focus{border-color:var(--accent)}
.sel{background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:8px 14px;color:var(--text);font:inherit;font-size:13px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:18px}
.stat{padding:16px 18px}
.stats>.card,.two>.card,.two>.stack>.card{margin-top:0}
.stat .v{font-family:var(--mono);font-size:26px;font-weight:700;letter-spacing:-.02em;margin-top:6px}
.tbl{width:100%;border-collapse:collapse;font-size:14px}
.tbl th{text-align:left;font-family:var(--mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--faint);font-weight:600;padding:0 10px 10px}
.tbl td{padding:14px 10px;border-top:1px solid var(--line);vertical-align:middle}
.tbl tr.click{cursor:pointer;transition:background .2s}
.tbl tr.click:hover{background:var(--panel)}
.num{font-family:var(--mono);text-align:right;white-space:nowrap}
.empty{padding:44px 24px;text-align:center}
.empty h3{font-family:var(--display);font-size:24px;font-weight:600;margin:0 0 8px;letter-spacing:-.01em}
.gchip{display:inline-block;font-family:var(--mono);font-size:11px;padding:2px 6px;border-radius:6px;margin-right:4px;background:var(--panel-2)}
.code{background:#0b0d14;border:1px solid var(--line);border-radius:14px;padding:14px 16px;overflow:auto;font:12.5px/1.6 var(--mono);color:#d9dbe4;margin:0;white-space:pre}
.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.two>*{min-width:0}
.sec2{margin-top:48px}
.sec2>h2{font-family:var(--display);font-size:clamp(26px,3vw,36px);letter-spacing:-.02em;font-weight:600;margin:0 0 6px}
.sec2>p.lead{color:var(--muted);margin:0 0 18px;max-width:640px}
.pill{display:inline-flex;align-items:center;gap:6px;font-family:var(--mono);font-size:11px;letter-spacing:.06em;padding:4px 9px;border-radius:999px;border:1px solid var(--line);color:var(--muted)}
.pill.ok{color:var(--up);border-color:rgba(62,230,168,.35)}
.pill.bad{color:var(--down);border-color:rgba(255,95,95,.35)}
.grid3{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}
.grid3 .card+.card{margin-top:0}
.faq details{border-top:1px solid var(--line);padding:16px 2px}
.faq summary{cursor:pointer;font-weight:600;list-style:none}
.faq summary::after{content:"+";float:right;color:var(--muted);transition:transform .3s var(--ease)}
.faq details[open] summary::after{transform:rotate(45deg)}
.faq p{color:var(--muted);margin:10px 0 0}
@media (max-width:900px){.stats{grid-template-columns:1fr 1fr}.two{grid-template-columns:1fr}}
@media (max-width:620px){.page{padding:24px 16px 0}.stat{padding:14px}.stat .v{font-size:21px}.stats{gap:10px}.grid3{grid-template-columns:1fr}.hide-sm{display:none}.search{min-width:0;flex:1}.tbl td,.tbl th{padding-left:6px;padding-right:6px}}
`;

export const SCAN = "https://sepolia.basescan.org";
export const scanAddr = (a?: string) => (a ? `${SCAN}/address/${a}` : "#");
export const scanTx = (h?: string) => (h ? `${SCAN}/tx/${h}` : "#");
