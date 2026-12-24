// 老 Word（.doc）和 WPS（.wps）：请电脑上已经装好的 Word、WPS 或 LibreOffice 转成 .docx，之后就和 .docx 一样。
// 转换只读原文件的一份副本，不开宏，不联网。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { openDocx } from './docx.mjs';

// 先 Word 再 WPS。给一个假密码：有密码的文件会直接报错，不会弹窗卡住
const PS = `$ErrorActionPreference='Stop'
foreach($n in 'Word.Application','KWPS.Application','WPS.Application'){
  $w=$null
  try{
    $w=New-Object -ComObject $n; $w.Visible=$false; $w.DisplayAlerts=0; try{$w.AutomationSecurity=3}catch{}
    $d=$w.Documents.Open($env:TI_IN,$false,$true,$false,'-'); try{$d.SaveAs2($env:TI_OUT,12)}catch{$d.SaveAs($env:TI_OUT,12)}; $d.Close(0)
    if(Test-Path $env:TI_OUT){exit 0}
  }catch{}finally{if($w){try{$w.Quit(0)}catch{}}}
}
exit 1`;
const office = () => process.platform === 'win32'
  ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map(d => path.join(d, 'LibreOffice', 'program', 'soffice.exe'))
  : process.platform === 'darwin' ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice', 'soffice'] : ['soffice', 'libreoffice'];

export function convert(buf, ext = '.doc') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trueink-')), src = path.join(dir, 'in' + ext), out = path.join(dir, 'in.docx'), opt = { stdio: 'ignore', timeout: 90000, windowsHide: true };
  try {
    fs.writeFileSync(src, buf);
    const tries = office().map(c => () => execFileSync(c, ['-env:UserInstallation=file://' + (process.platform === 'win32' ? '/' : '') + encodeURI(path.join(dir, 'profile').replace(/\\/g, '/')), '--headless', '--convert-to', 'docx', '--outdir', dir, src], opt));
    if (process.platform === 'win32') tries.unshift(() => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PS, 'utf16le').toString('base64')], { ...opt, env: { ...process.env, TI_IN: src, TI_OUT: out } }));
    for (const f of tries) { try { f(); } catch { /* 没装，或者打不开，换下一个 */ } if (fs.existsSync(out)) return fs.readFileSync(out); }
    return null;
  } finally { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* 程序还占着，留给系统清理 */ } }
}
export function openOld(buf) {
  // 有些 .doc、.wps 里面其实已经是 .docx，或者是 RTF
  const zip = buf.subarray(0, 2).toString() === 'PK', rtf = buf.subarray(0, 5).toString() === '{\\rtf';
  if (!zip && !rtf && buf.readUInt32BE?.(0) !== 0xd0cf11e0) throw new Error('这不是能读的 .doc 或 .wps 文件');
  const docx = zip ? buf : convert(buf, rtf ? '.rtf' : '.doc');
  if (!docx) throw new Error('没能自动转换这个文件。它可能有密码，或者电脑上没有 Word、WPS、LibreOffice。请在 Word 或 WPS 里打开它，另存为 .docx 再来');
  const doc = openDocx(docx), had = t => buf.includes(Buffer.from(t, 'utf16le'));
  if (!zip && (had('ObjectPool') || had('Equation Native')) && !/<w:object|<m:oMath/.test(doc.xml)) throw new Error('自动转换会丢掉里面的公式。请在 Word 或 WPS 里打开它，另存为 .docx 再来');
  return { ...doc, keep: { buf: docx, ext: '.docx' }, ...(zip ? {} : { note: '已转成 .docx 再改，存出来的也是 .docx，请打开看一眼排版' }) };
}
