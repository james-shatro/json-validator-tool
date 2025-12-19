import logo from './logo.svg';
import React, { useState, useEffect, useRef } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const JsonComparisonTool = () => {
  const [leftJson, setLeftJson] = useState('');
  const [rightJson, setRightJson] = useState('');
  const [includeFields, setIncludeFields] = useState('');
  const [leftHighlights, setLeftHighlights] = useState({});
  const [rightHighlights, setRightHighlights] = useState({});
  const [leftError, setLeftError] = useState('');
  const [rightError, setRightError] = useState('');
  const [leftSuggestions, setLeftSuggestions] = useState([]);
  const [rightSuggestions, setRightSuggestions] = useState([]);
  const [diffStats, setDiffStats] = useState({ onlyLeft: [], onlyRight: [], different: [] });
  const [showOnlyDiffs, setShowOnlyDiffs] = useState(false);
  const [filteredLeftJson, setFilteredLeftJson] = useState('');
  const [filteredRightJson, setFilteredRightJson] = useState('');
  
  const leftTextareaRef = useRef(null);
  const rightTextareaRef = useRef(null);
  const leftBackdropRef = useRef(null);
  const rightBackdropRef = useRef(null);
  const syncScrollRef = useRef(null);

  const handleSyncScroll = (e) => {
    const scrollTop = e.target.scrollTop;
    if (leftTextareaRef.current) leftTextareaRef.current.scrollTop = scrollTop;
    if (rightTextareaRef.current) rightTextareaRef.current.scrollTop = scrollTop;
    if (leftBackdropRef.current) leftBackdropRef.current.scrollTop = scrollTop;
    if (rightBackdropRef.current) rightBackdropRef.current.scrollTop = scrollTop;
  };

  const handleTextareaScroll = (e) => {
    if (syncScrollRef.current) syncScrollRef.current.scrollTop = e.target.scrollTop;
  };

  const formatJson = (json, setJson) => {
    try {
      const formatted = JSON.stringify(JSON.parse(json), null, 2);
      setJson(formatted);
    } catch (e) {}
  };

  const suggestFixes = (json) => {
    const suggestions = [];
    try {
      JSON.parse(json);
      return [];
    } catch (e) {
      const lines = json.split('\n');
      for (let i = 0; i < lines.length - 1; i++) {
        const line = lines[i].trim();
        const nextLine = lines[i + 1].trim();
        if ((line.endsWith('"') || line.endsWith('}') || line.endsWith(']')) && !line.endsWith(',') && (nextLine.startsWith('"') || nextLine.startsWith('{'))) {
          suggestions.push(`Line ${i + 1}: Missing comma`);
        }
      }
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].trim().endsWith(',}') || lines[i].trim().endsWith(',]')) {
          suggestions.push(`Line ${i + 1}: Remove trailing comma`);
        }
      }
      if (json.includes("'")) suggestions.push(`Use double quotes (")`);
      if (suggestions.length === 0) suggestions.push(`Syntax error: ${e.message}`);
    }
    return suggestions;
  };

  const parseIncludeFields = (str) => {
    if (!str.trim()) return null;
    return str.split(',').map(f => f.trim()).filter(f => f);
  };

  const shouldIncludeField = (path, list) => {
    if (!list) return true;
    for (const inc of list) {
      if (path === inc) return true;
      if (inc.startsWith('*.') && path.endsWith(inc.substring(1))) return true;
      if (inc.endsWith('.*') && path.startsWith(inc.substring(0, inc.length - 2) + '.')) return true;
    }
    return false;
  };

  const hasTemplate = (v) => typeof v === 'string' && /\{[^}]+\}/.test(v);

  const resolveTemplate = (tmpl, flat) => {
    const vars = (tmpl.match(/\{([^}]+)\}/g) || []).map(m => m.slice(1, -1));
    let res = tmpl;
    for (const v of vars) {
      if (flat[v] === undefined || flat[v] === null) return null;
      res = res.replace(`{${v}}`, String(flat[v]));
    }
    return res;
  };

  const compareValues = (lv, rv, lf, rf) => {
    if (hasTemplate(lv)) {
      const resolved = resolveTemplate(lv, rf);
      return resolved === null ? false : resolved === String(rv);
    }
    return JSON.stringify(lv) === JSON.stringify(rv);
  };

  const flattenJson = (obj, prefix = '') => {
    const res = {};
    if (obj === null || obj === undefined || typeof obj !== 'object') {
      res[prefix || 'root'] = obj;
      return res;
    }
    if (Array.isArray(obj)) {
      obj.forEach((item, i) => Object.assign(res, flattenJson(item, prefix ? `${prefix}[${i}]` : `[${i}]`)));
    } else {
      Object.keys(obj).forEach(k => Object.assign(res, flattenJson(obj[k], prefix ? `${prefix}.${k}` : k)));
    }
    return res;
  };

  const mapPathsToLines = (jsonStr, flat) => {
    const lines = jsonStr.split('\n');
    const map = {};
    Object.keys(flat).forEach(path => {
      const parts = path.split(/\.|\[|\]/).filter(p => p && p !== 'root');
      if (parts.length === 0) return;
      const leaf = parts[parts.length - 1];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.includes(`"${leaf}"`) && line.includes(':') && !line.trim().endsWith('{') && !line.trim().endsWith('[')) {
          map[path] = [i + 1];
          break;
        }
      }
    });
    return map;
  };

  // Filter JSON to only show fields with differences
  const filterJsonToDiffs = (jsonStr, diffPaths) => {
    if (!jsonStr.trim() || diffPaths.length === 0) return jsonStr;
    
    try {
      const obj = JSON.parse(jsonStr);
      const filtered = {};
      
      diffPaths.forEach(path => {
        const parts = path.split(/\.|\[|\]/).filter(p => p);
        let current = obj;
        let filteredCurrent = filtered;
        
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i];
          const isLast = i === parts.length - 1;
          
          if (isLast) {
            filteredCurrent[part] = current[part];
          } else {
            if (!filteredCurrent[part]) {
              filteredCurrent[part] = Array.isArray(current[part]) ? [] : {};
            }
            filteredCurrent = filteredCurrent[part];
            current = current[part];
          }
        }
      });
      
      return JSON.stringify(filtered, null, 2);
    } catch (e) {
      return jsonStr;
    }
  };

  const compareJsons = () => {
    setLeftError('');
    setRightError('');
    setLeftHighlights({});
    setRightHighlights({});
    setLeftSuggestions([]);
    setRightSuggestions([]);

    if (leftJson.trim()) setLeftSuggestions(suggestFixes(leftJson));
    if (rightJson.trim()) setRightSuggestions(suggestFixes(rightJson));
    if (!leftJson.trim() && !rightJson.trim()) return;

    const incList = parseIncludeFields(includeFields);
    const stats = { onlyLeft: [], onlyRight: [], different: [] };

    try {
      const lObj = leftJson.trim() ? JSON.parse(leftJson) : {};
      const rObj = rightJson.trim() ? JSON.parse(rightJson) : {};
      const lFlat = flattenJson(lObj);
      const rFlat = flattenJson(rObj);
      const lMap = mapPathsToLines(leftJson, lFlat);
      const rMap = mapPathsToLines(rightJson, rFlat);
      const lHigh = {};
      const rHigh = {};

      Object.keys(lFlat).forEach(k => {
        const lines = lMap[k] || [];
        if (!(k in rFlat)) {
          lines.forEach(l => { lHigh[l] = 'red'; });
          stats.onlyLeft.push(k);
        } else if (shouldIncludeField(k, incList) && !compareValues(lFlat[k], rFlat[k], lFlat, rFlat)) {
          lines.forEach(l => { lHigh[l] = 'amber'; });
          stats.different.push({ field: k, left: lFlat[k], right: rFlat[k] });
        }
      });

      Object.keys(rFlat).forEach(k => {
        const lines = rMap[k] || [];
        if (!(k in lFlat)) {
          lines.forEach(l => { rHigh[l] = 'green'; });
          stats.onlyRight.push(k);
        } else if (shouldIncludeField(k, incList) && !compareValues(lFlat[k], rFlat[k], lFlat, rFlat)) {
          lines.forEach(l => { rHigh[l] = 'amber'; });
        }
      });

      setLeftHighlights(lHigh);
      setRightHighlights(rHigh);
      setDiffStats(stats);

      // Create filtered JSONs
      const allLeftDiffs = [...stats.onlyLeft, ...stats.different.map(d => d.field)];
      const allRightDiffs = [...stats.onlyRight, ...stats.different.map(d => d.field)];
      setFilteredLeftJson(filterJsonToDiffs(leftJson, allLeftDiffs));
      setFilteredRightJson(filterJsonToDiffs(rightJson, allRightDiffs));

    } catch (e) {
      if (leftJson.trim()) {
        try { JSON.parse(leftJson); }
        catch (err) { setLeftError(`Invalid JSON: ${err.message}`); }
      }
      if (rightJson.trim()) {
        try { JSON.parse(rightJson); }
        catch (err) { setRightError(`Invalid JSON: ${err.message}`); }
      }
    }
  };

  useEffect(() => {
    const t = setTimeout(compareJsons, 100);
    return () => clearTimeout(t);
  }, [leftJson, rightJson, includeFields]);

  const handleKeyDown = (e, setText) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const {selectionStart: s, selectionEnd: end, value: v} = e.target;
      setText(v.substring(0, s) + '  ' + v.substring(end));
      setTimeout(() => { e.target.selectionStart = e.target.selectionEnd = s + 2; }, 0);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const {selectionStart: s, value: v} = e.target;
      const before = v.substring(0, s);
      const lineStart = before.lastIndexOf('\n') + 1;
      const line = before.substring(lineStart);
      const indent = (line.match(/^(\s*)/) || ['', ''])[1];
      const extra = line.trim().endsWith('{') || line.trim().endsWith('[') ? '  ' : '';
      setText(v.substring(0, s) + '\n' + indent + extra + v.substring(s));
      setTimeout(() => { e.target.selectionStart = e.target.selectionEnd = s + 1 + indent.length + extra.length; }, 0);
    }
  };

  const renderBackdrop = (json, high) => {
    if (!json) return null;
    return json.split('\n').map((line, i) => {
      const n = i + 1;
      const h = high[n];
      const bg = h === 'red' ? 'rgba(239,68,68,0.2)' : h === 'amber' ? 'rgba(245,158,11,0.2)' : h === 'green' ? 'rgba(34,197,94,0.2)' : 'transparent';
      const esc = line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
      const syn = esc
        .replace(/"([^"]+)":/g, '<span style="color:#60a5fa;">"$1"</span>:')
        .replace(/:&nbsp;"([^"]*)"/g, ':&nbsp;<span style="color:#34d399;">"$1"</span>')
        .replace(/:&nbsp;(-?\d+\.?\d*)/g, ':&nbsp;<span style="color:#a78bfa;">$1</span>')
        .replace(/:&nbsp;(true|false|null)/g, ':&nbsp;<span style="color:#fb923c;">$1</span>')
        .replace(/(\[|\]|\{|\})/g, '<span style="color:#9ca3af;">$1</span>');
      return (
        <div key={i} style={{backgroundColor:bg,minHeight:'21px',lineHeight:'21px',whiteSpace:'pre',fontFamily:'ui-monospace,monospace',fontSize:'14px'}}>
          <span style={{color:'#6b7280',display:'inline-block',width:'50px',textAlign:'right',marginRight:'12px',userSelect:'none'}}>{n}</span>
          <span dangerouslySetInnerHTML={{__html:syn||'&nbsp;'}}/>
        </div>
      );
    });
  };

  const taStyle = {fontFamily:'ui-monospace,monospace',fontSize:'14px',lineHeight:'21px',padding:0,paddingLeft:'62px',margin:0,border:'none',outline:'none',resize:'none',width:'100%',height:'100%',background:'transparent',color:'rgba(229,231,235,0.8)',position:'absolute',top:0,left:0,zIndex:1,caretColor:'white',whiteSpace:'pre',overflowWrap:'normal',tabSize:2,overflow:'hidden'};
  const total = diffStats.onlyLeft.length + diffStats.onlyRight.length + diffStats.different.length;

  const displayLeftJson = showOnlyDiffs ? filteredLeftJson : leftJson;
  const displayRightJson = showOnlyDiffs ? filteredRightJson : rightJson;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white">
      <div className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-sm">
        <div className="max-w-full mx-auto px-8 py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-transparent">JSON Comparison Tool</h1>
              <p className="text-slate-400 text-sm mt-1">Compare and validate JSON with template matching</p>
            </div>
            <button 
              onClick={() => setShowOnlyDiffs(!showOnlyDiffs)} 
              className={`flex items-center gap-2 px-5 py-2.5 rounded-lg font-medium transition-all shadow-lg ${showOnlyDiffs ? 'bg-gradient-to-r from-purple-600 to-purple-500 hover:from-purple-500 hover:to-purple-400 shadow-purple-500/20' : 'bg-slate-700 hover:bg-slate-600'}`}
            >
              {showOnlyDiffs ? <Eye size={18}/> : <EyeOff size={18}/>}
              {showOnlyDiffs ? 'Show All Fields' : 'Show Only Differences'}
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-full mx-auto px-8 py-6">
        <div className="mb-6 bg-blue-500/10 border border-blue-500/30 rounded-xl px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="text-blue-400">💡</div>
            <div className="text-sm text-blue-200">
              <strong>Template Matching:</strong> Use <code className="bg-blue-500/20 px-2 py-1 rounded text-xs">{`{fieldName}`}</code> in left JSON. Example: <code className="bg-blue-500/20 px-2 py-1 rounded text-xs">{`"pid": "{cid}-{iid}"`}</code>
            </div>
          </div>
        </div>

        <div className="mb-6 bg-slate-800/50 border border-slate-700 rounded-xl px-5 py-4">
          <label className="block text-sm font-semibold text-slate-300 mb-2">Include Fields for Value Comparison</label>
          <input type="text" value={includeFields} onChange={(e) => setIncludeFields(e.target.value)} placeholder="Leave empty for all, or: price, order.total, items[0].qty" className="w-full bg-slate-900/70 border border-slate-600 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"/>
          <p className="text-xs text-slate-500 mt-2">Only these fields show value diffs (amber). Red/green always show.</p>
        </div>

        <div className="flex gap-4">
          <div className="flex-1">
            <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden shadow-xl">
              <div className="flex justify-between items-center px-5 py-3 border-b border-slate-700 bg-slate-900/50">
                <h2 className="text-lg font-semibold">Left JSON</h2>
                <button onClick={() => formatJson(leftJson, setLeftJson)} className="text-sm px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors">Format</button>
              </div>
              <div className="relative" style={{height:'630px'}}>
                <div ref={leftBackdropRef} className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-hidden">{renderBackdrop(displayLeftJson, leftHighlights)}</div>
                <textarea ref={leftTextareaRef} value={displayLeftJson} onChange={(e) => !showOnlyDiffs && setLeftJson(e.target.value)} onScroll={handleTextareaScroll} onKeyDown={(e) => !showOnlyDiffs && handleKeyDown(e, setLeftJson)} style={taStyle} placeholder="Paste first JSON..." spellCheck={false} readOnly={showOnlyDiffs}/>
              </div>
            </div>
            {leftError && <div className="mt-3 bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3"><div className="flex gap-2"><span className="text-red-400">⚠</span><div className="text-sm text-red-300">{leftError}</div></div></div>}
            {leftSuggestions.length > 0 && <div className="mt-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg px-4 py-3"><div className="text-sm text-yellow-200"><div className="font-semibold mb-2">💡 Fixes:</div><ul className="space-y-1 pl-4">{leftSuggestions.map((s,i) => <li key={i} className="list-disc">{s}</li>)}</ul></div></div>}
          </div>

          <div className="w-4 flex flex-col pt-14">
            <div ref={syncScrollRef} onScroll={handleSyncScroll} className="overflow-y-scroll overflow-x-hidden bg-slate-700/50 rounded-lg" style={{height:'630px'}}><div style={{height:'3000px',width:'1px'}}/></div>
          </div>

          <div className="flex-1">
            <div className="bg-slate-800/50 border border-slate-700 rounded-xl overflow-hidden shadow-xl">
              <div className="flex justify-between items-center px-5 py-3 border-b border-slate-700 bg-slate-900/50">
                <h2 className="text-lg font-semibold">Right JSON</h2>
                <button onClick={() => formatJson(rightJson, setRightJson)} className="text-sm px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors">Format</button>
              </div>
              <div className="relative" style={{height:'630px'}}>
                <div ref={rightBackdropRef} className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-hidden">{renderBackdrop(displayRightJson, rightHighlights)}</div>
                <textarea ref={rightTextareaRef} value={displayRightJson} onChange={(e) => !showOnlyDiffs && setRightJson(e.target.value)} onScroll={handleTextareaScroll} onKeyDown={(e) => !showOnlyDiffs && handleKeyDown(e, setRightJson)} style={taStyle} placeholder="Paste second JSON..." spellCheck={false} readOnly={showOnlyDiffs}/>
              </div>
            </div>
            {rightError && <div className="mt-3 bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3"><div className="flex gap-2"><span className="text-red-400">⚠</span><div className="text-sm text-red-300">{rightError}</div></div></div>}
            {rightSuggestions.length > 0 && <div className="mt-3 bg-yellow-500/10 border border-yellow-500/30 rounded-lg px-4 py-3"><div className="text-sm text-yellow-200"><div className="font-semibold mb-2">💡 Fixes:</div><ul className="space-y-1 pl-4">{rightSuggestions.map((s,i) => <li key={i} className="list-disc">{s}</li>)}</ul></div></div>}
          </div>
        </div>

        {/* Real-time Diff Summary */}
        {total > 0 && (
          <div className="mt-8 bg-slate-800/50 border border-slate-700 rounded-xl p-6">
            <h3 className="text-xl font-bold mb-4 text-slate-200">Differences Summary</h3>
            <div className="grid grid-cols-3 gap-6">
              {diffStats.onlyLeft.length > 0 && (
                <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                    <span className="font-semibold text-red-300">Only in Left ({diffStats.onlyLeft.length})</span>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-auto">
                    {diffStats.onlyLeft.map((f, i) => <div key={i} className="text-sm text-red-200 font-mono">• {f}</div>)}
                  </div>
                </div>
              )}
              {diffStats.different.length > 0 && (
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-3 h-3 bg-amber-500 rounded-full"></div>
                    <span className="font-semibold text-amber-300">Different Values ({diffStats.different.length})</span>
                  </div>
                  <div className="space-y-2 max-h-40 overflow-auto">
                    {diffStats.different.map(({field, left, right}, i) => (
                      <div key={i} className="text-sm">
                        <div className="text-amber-200 font-mono font-semibold">• {field}</div>
                        <div className="text-xs text-amber-300/70 ml-3">L: {JSON.stringify(left)}</div>
                        <div className="text-xs text-amber-300/70 ml-3">R: {JSON.stringify(right)}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {diffStats.onlyRight.length > 0 && (
                <div className="bg-green-500/10 border border-green-500/30 rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                    <span className="font-semibold text-green-300">Only in Right ({diffStats.onlyRight.length})</span>
                  </div>
                  <div className="space-y-1 max-h-40 overflow-auto">
                    {diffStats.onlyRight.map((f, i) => <div key={i} className="text-sm text-green-200 font-mono">• {f}</div>)}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {total === 0 && leftJson.trim() && rightJson.trim() && !leftError && !rightError && (
          <div className="mt-8 bg-green-500/10 border border-green-500/30 rounded-xl p-6 text-center">
            <div className="text-4xl mb-2">✅</div>
            <div className="text-xl font-semibold text-green-300">No differences found!</div>
            <div className="text-sm text-green-200 mt-1">JSONs are identical</div>
          </div>
        )}

        <div className="mt-6 flex justify-center gap-6">
          <div className="flex items-center gap-2 bg-slate-800/50 px-4 py-2 rounded-lg border border-slate-700">
            <div className="w-3 h-3 bg-red-500/30 border border-red-500 rounded-sm"></div>
            <span className="text-sm text-slate-300">Only in Left</span>
          </div>
          <div className="flex items-center gap-2 bg-slate-800/50 px-4 py-2 rounded-lg border border-slate-700">
            <div className="w-3 h-3 bg-amber-500/30 border border-amber-500 rounded-sm"></div>
            <span className="text-sm text-slate-300">Different Values</span>
          </div>
          <div className="flex items-center gap-2 bg-slate-800/50 px-4 py-2 rounded-lg border border-slate-700">
            <div className="w-3 h-3 bg-green-500/30 border border-green-500 rounded-sm"></div>
            <span className="text-sm text-slate-300">Only in Right</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default JsonComparisonTool;
