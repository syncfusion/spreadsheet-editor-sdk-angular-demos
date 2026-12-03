const WCAG_TAGS: { [tag: string]: string } = {
    wcag2a: 'WCAG A', wcag2aa: 'WCAG AA', wcag2aaa: 'WCAG AAA',
    wcag21a: 'WCAG 2.1 A', wcag21aa: 'WCAG 2.1 AA',
    wcag22aa: 'WCAG 2.2 AA'
};

interface ReportRow {
    description: string;
    id: string;
    wcag: string;
    nodes: number;
    passed: boolean;
    element: string;
}

/**
 * Runs axe-core against the sample on the current page and writes the result
 * into the already opened (blank) window.
 */
export async function openAccessibilityReport(target: Window, context: Element): Promise<void> {
    target.document.title = 'Accessibility Report';
    target.document.body.innerHTML = '<p style="font-family:Segoe UI,sans-serif;padding:24px">Running accessibility checks…</p>';
    try {
        const axe: any = (await import('axe-core')).default;
        const results: any = await axe.run(context, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }
        });
        const rows: ReportRow[] = [];
        let bestPractices = 0;
        const add = (rule: any, passed: boolean): void => {
            const standard: string = (rule.tags as string[]).filter((t: string) => WCAG_TAGS[t]).map((t: string) => WCAG_TAGS[t])[0];
            if (!standard) {
                if (passed && (rule.tags as string[]).indexOf('best-practice') !== -1) { bestPractices++; }
                return;
            }
            const first: any = rule.nodes[0];
            rows.push({
                description: rule.help, id: rule.id, wcag: standard, nodes: rule.nodes.length, passed,
                element: first ? first.target.join(' ') + ' (' + rule.nodes.length + ' nodes)' : ''
            });
        };
        results.violations.forEach((r: any) => add(r, false));
        results.passes.forEach((r: any) => add(r, true));
        rows.sort((a: ReportRow, b: ReportRow) => a.id.localeCompare(b.id));
        const fails: number = rows.filter((r: ReportRow) => !r.passed).length;
        const passes: number = rows.length - fails;
        const score: number = rows.length ? Math.round((passes / rows.length) * 100) : 100;
        target.document.open();
        target.document.write(buildHtml(rows, score, passes, fails, bestPractices));
        target.document.close();
    } catch (e) {
        target.document.body.innerHTML = '<p style="font-family:Segoe UI,sans-serif;padding:24px">Unable to generate the accessibility report.</p>';
    }
}

function buildHtml(rows: ReportRow[], score: number, passes: number, fails: number, best: number): string {
    const data: string = JSON.stringify(rows).replace(/</g, '\\u003c');
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Accessibility Report</title>
<style>
body{margin:0;padding:24px;background:#f5f5f5;font-family:"Segoe UI",Roboto,sans-serif;font-size:14px;color:#1f2937}
.wrap{display:flex;gap:24px;align-items:flex-start}
.side{width:360px;flex:none}
.card{background:#fff;border-radius:4px;box-shadow:0 1px 3px rgba(0,0,0,.25);padding:12px;margin-bottom:16px}
.card h2{font-size:16px;font-weight:400;margin:0 0 16px}
.score{font-size:48px;font-weight:600;color:#1d6fd0;margin:24px 0 12px}
.card p{margin:0;line-height:1.5}
.metric{display:flex;justify-content:space-between;padding:6px 0}
.main{flex:1;min-width:0;background:#fff;border:1px solid #e0e0e0}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;min-width:900px}
th,td{text-align:left;padding:10px;border-bottom:1px solid #e0e0e0;vertical-align:middle}
th{font-weight:500;border-top:0}
.badge{display:inline-block;min-width:24px;padding:3px 8px;border-radius:12px;background:#0b6a0b;color:#fff;font-weight:600;text-align:center}
.badge.fail{background:#b3261e}
.ok{color:#2e7d32;font-size:18px}.bad{color:#b3261e;font-size:18px}
.pager{display:flex;align-items:center;gap:6px;padding:10px}
.pager button{min-width:30px;height:30px;border:0;background:#fff;cursor:pointer;font-size:14px}
.pager button.on{background:#1d6fd0;color:#fff;border-radius:2px}
.pager button:disabled{opacity:.4;cursor:default}
.pager .info{margin-left:auto}
@media(max-width:900px){.wrap{flex-direction:column}.side{width:100%}}
</style></head><body><div class="wrap">
<div class="side">
<div class="card"><h2>Status Score</h2><div class="score">${score}</div>
<p>Accessibility conformance is evaluated through a combination of automated testing, manual audits, and expert review to identify issues that may extend beyond automated detection capabilities.</p></div>
<div class="card"><h2>Quick Metrics</h2>
<div class="metric"><span><span class="ok">&#10003;</span> Pass Checks</span><span>${passes}</span></div>
<div class="metric"><span><span class="bad">&#10007;</span> Fails</span><span>${fails}</span></div>
<div class="metric"><span>&#9432; Best Practices</span><span>${best}</span></div></div>
</div>
<div class="main"><div class="scroll"><table><thead><tr><th>#</th><th>Description</th><th>Axe Rule ID</th><th>WCAG</th><th>Nodes</th><th>Status</th><th>Element</th></tr></thead><tbody id="rows"></tbody></table></div>
<div class="pager" id="pager"></div></div></div>
<script>
var data=${data},size=8,page=1;
function esc(v){return String(v).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function render(){
 var pages=Math.max(1,Math.ceil(data.length/size)),start=(page-1)*size,h='';
 data.slice(start,start+size).forEach(function(r,i){
  h+='<tr><td>'+(start+i+1)+'</td><td>'+esc(r.description)+'</td><td>'+esc(r.id)+'</td><td>'+esc(r.wcag)+'</td><td><span class="badge'+(r.passed?'':' fail')+'">'+r.nodes+'</span></td><td>'+(r.passed?'<span class="ok" title="Pass">&#10003;</span>':'<span class="bad" title="Fail">&#10007;</span>')+'</td><td>'+esc(r.element)+'</td></tr>';
 });
 document.getElementById('rows').innerHTML=h;
 var p='<button '+(page===1?'disabled':'')+' data-p="1" aria-label="First page">&#171;</button><button '+(page===1?'disabled':'')+' data-p="'+(page-1)+'" aria-label="Previous page">&#8249;</button>';
 for(var n=1;n<=pages;n++){p+='<button class="'+(n===page?'on':'')+'" data-p="'+n+'" aria-label="Page '+n+'">'+n+'</button>';}
 p+='<button '+(page===pages?'disabled':'')+' data-p="'+(page+1)+'" aria-label="Next page">&#8250;</button><button '+(page===pages?'disabled':'')+' data-p="'+pages+'" aria-label="Last page">&#187;</button>';
 p+='<span class="info">'+page+' of '+pages+' pages ('+data.length+' items)</span>';
 document.getElementById('pager').innerHTML=p;
}
document.getElementById('pager').addEventListener('click',function(e){var b=e.target.closest('button');if(b&&!b.disabled){page=+b.getAttribute('data-p');render();}});
render();
</script></body></html>`;
}
