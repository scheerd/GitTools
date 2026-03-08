// GitTools graph renderer — three-pane layout.
// Canvas: branch labels + graph lanes/edges/nodes
// HTML: commit info (hash, tags, messages) in #commit-list
// Called from Blazor via JS interop: gitGraph.draw(gitData, filterMode, overrideHead)

window.gitGraph = (function () {
    const COLORS = [
        '#ffffff','#4ec9b0','#dcdcaa','#ce9178','#c586c0',
        '#4fc1ff','#d16969','#6a9955','#b5cea8','#d7ba7d'
    ];
    const NODE_R = 4;
    const COL_W = 18;
    const ROW_H = 22;
    const TOP_PAD = 10;

    let expandedGroups = new Set();
    let dotNetRef = null;
    let selectedCommit = null; // hash of selected commit (JS-only state)

    function shorten(hash, map) {
        const s = hash.substring(0, 7);
        return map[s] ? s : hash;
    }

    function draw(gitData, filterMode, overrideHead) {
        try {
        const allBranches = gitData.branches;
        let branches;
        if (filterMode === 'active') {
            const ln = new Set(allBranches.filter(b => !b.remote).map(b => b.name));
            branches = allBranches.filter(b => !b.remote || ln.has(b.name.replace(/^origin\//, '')));
        } else {
            branches = allBranches;
        }

        // Build maps
        const cMap = {};
        const childMap = {};
        gitData.commits.forEach(c => { cMap[c.hash] = c; childMap[c.hash] = []; });
        gitData.commits.forEach(c => {
            (c.parents||[]).forEach(p => {
                const ps = shorten(p, cMap);
                if (childMap[ps]) childMap[ps].push(c.hash);
            });
        });

        // Connected mode filter
        if (filterMode === 'connected') {
            const localChainCommits = new Set();
            branches.filter(b => !b.remote).forEach(br => {
                let h = shorten(br.tip, cMap);
                while (h) {
                    if (!cMap[h] || localChainCommits.has(h)) break;
                    localChainCommits.add(h);
                    const c = cMap[h];
                    h = (c.parents && c.parents.length) ? shorten(c.parents[0], cMap) : null;
                }
            });
            const connectedBranches = new Set();
            branches.filter(b => !b.remote).forEach(b => connectedBranches.add(b.name));
            const remoteOnly = branches.filter(b => b.remote && !connectedBranches.has(b.name.replace(/^origin\//, '')));
            remoteOnly.forEach(br => {
                const tipH = shorten(br.tip, cMap);
                if (localChainCommits.has(tipH)) return;
                connectedBranches.add(br.name);
            });
            branches = branches.filter(b => connectedBranches.has(b.name) || connectedBranches.has(b.name.replace(/^origin\//, '')));
        }

        // Reachability from branch tips (which commits to display)
        const tips = new Set(branches.map(b => b.tip));
        const reach = new Set();
        function walk(h) {
            if (reach.has(h)) return;
            reach.add(h);
            const c = cMap[h];
            if (c) (c.parents||[]).forEach(p => walk(shorten(p, cMap)));
        }
        tips.forEach(t => walk(t));
        const commits = gitData.commits.filter(c => reach.has(c.hash));

        // HEAD reachability — for dimming when a visual HEAD is selected
        const headHash = overrideHead || gitData.headCommit;
        const headReach = new Set();
        const showHeadReach = overrideHead && overrideHead !== gitData.headCommit;
        if (showHeadReach) {
            function walkHead(h) {
                h = shorten(h, cMap);
                if (headReach.has(h) || !cMap[h]) return;
                headReach.add(h);
                const c = cMap[h];
                (c.parents||[]).forEach(p => walkHead(p));
            }
            walkHead(overrideHead);
        }

        // Find interesting commits
        const forks = new Set();
        commits.forEach(c => { if ((childMap[c.hash]||[]).filter(k=>reach.has(k)).length > 1) forks.add(c.hash); });
        const interesting = new Set();
        commits.forEach(c => {
            if (tips.has(c.hash) || forks.has(c.hash)) interesting.add(c.hash);
            if ((c.parents||[]).length !== 1) interesting.add(c.hash);
            (c.parents||[]).forEach(p => { if (forks.has(shorten(p,cMap))) interesting.add(c.hash); });
        });

        // Build display list
        const displayNodes = [];
        let group = [];
        commits.forEach(c => {
            if (interesting.has(c.hash)) {
                if (group.length) { displayNodes.push({type:'group', commits:group, id:'g_'+group[0].hash}); group=[]; }
                displayNodes.push({type:'commit', commit:c});
            } else {
                group.push(c);
            }
        });
        if (group.length) displayNodes.push({type:'group', commits:group, id:'g_'+group[0].hash});

        // Flatten for rendering
        const rows = [];
        displayNodes.forEach(n => {
            if (n.type === 'commit') {
                rows.push({hash: n.commit.hash, commit: n.commit});
            } else if (expandedGroups.has(n.id)) {
                rows.push({isGroupLabel: true, groupId: n.id, groupCount: n.commits.length, label: `collapse ${n.commits.length} commits`, hash: '_collapse_'+n.id, parentLane: null});
                n.commits.forEach(c => rows.push({hash: c.hash, commit: c}));
            } else {
                const first = n.commits[0], last = n.commits[n.commits.length-1];
                rows.push({isGroupLabel: true, groupId: n.id, groupCount: n.commits.length, label: `${n.commits.length} commits`, hash: '_group_'+n.id, firstHash: first.hash, lastHash: last.hash, commit: first, lastCommit: last});
            }
        });

        // Assign lanes
        const laneMap = {};
        let laneCount = 0;
        const branchColor = {};
        const rawNames = [...new Set(branches.filter(b=>!b.remote).map(b=>b.name))];

        // Branch ancestry
        const brTipMap = {};
        rawNames.forEach(brName => {
            const br = branches.find(b => b.name===brName && !b.remote);
            if (br) brTipMap[brName] = shorten(br.tip, cMap);
        });

        const brAncestors = {};
        rawNames.forEach(brName => {
            const ancestors = new Set();
            let h = brTipMap[brName];
            while (h) {
                h = shorten(h, cMap);
                if (!cMap[h] || ancestors.has(h)) break;
                ancestors.add(h);
                const c = cMap[h];
                h = (c.parents && c.parents.length) ? c.parents[0] : null;
            }
            brAncestors[brName] = ancestors;
        });

        const brParent = {};
        const brChildren = {};
        rawNames.forEach(n => { brChildren[n] = []; });
        rawNames.forEach(brName => {
            let bestParent = null, bestDepth = Infinity;
            rawNames.forEach(otherName => {
                if (otherName === brName) return;
                const otherTip = brTipMap[otherName];
                if (!brAncestors[brName].has(otherTip)) return;
                let depth = 0, h = brTipMap[brName];
                while (h) {
                    h = shorten(h, cMap);
                    if (h === otherTip) break;
                    if (!cMap[h]) { depth = Infinity; break; }
                    depth++;
                    const c = cMap[h];
                    h = (c.parents && c.parents.length) ? c.parents[0] : null;
                }
                if (depth < bestDepth) { bestDepth = depth; bestParent = otherName; }
            });
            brParent[brName] = bestParent;
        });

        rawNames.forEach(brName => {
            if (brParent[brName]) brChildren[brParent[brName]].push(brName);
        });

        const commitIdx = {};
        commits.forEach((c, i) => { commitIdx[c.hash] = i; });
        rawNames.forEach(brName => {
            brChildren[brName].sort((a, b) => (commitIdx[brTipMap[b]] || 0) - (commitIdx[brTipMap[a]] || 0));
        });

        // DFS lane order
        const localNames = [];
        const roots = rawNames.filter(n => !brParent[n]);
        const masterName = roots.find(n => n === 'master' || n === 'main');
        if (masterName) {
            roots.splice(roots.indexOf(masterName), 1);
            roots.unshift(masterName);
        }
        function dfsOrder(name) {
            localNames.push(name);
            (brChildren[name] || []).forEach(child => dfsOrder(child));
        }
        roots.forEach(r => dfsOrder(r));
        rawNames.forEach(n => { if (!localNames.includes(n)) localNames.push(n); });

        // Allocate lanes
        const branchTips = {};
        localNames.forEach(brName => {
            const br = branches.find(b => b.name===brName && !b.remote);
            if (!br) return;
            const lane = laneCount++;
            branchColor[brName] = COLORS[lane % COLORS.length];
            const tipH = shorten(br.tip, cMap);
            branchTips[brName] = { lane, tipHash: tipH };
            if (cMap[tipH] && laneMap[tipH] === undefined) laneMap[tipH] = lane;
        });

        localNames.forEach(brName => {
            const bt = branchTips[brName];
            if (!bt) return;
            let h = bt.tipHash;
            while (h) {
                h = shorten(h, cMap);
                if (!cMap[h]) break;
                if (laneMap[h] !== undefined && laneMap[h] !== bt.lane) break;
                if (laneMap[h] === undefined) laneMap[h] = bt.lane;
                const c = cMap[h];
                h = (c.parents && c.parents.length) ? c.parents[0] : null;
            }
        });
        // Fallback: inherit lane from nearest assigned child (NOT lane 0)
        commits.forEach(c => {
            if (laneMap[c.hash] !== undefined) return;
            const children = (childMap[c.hash] || []).filter(ch => laneMap[ch] !== undefined);
            if (children.length > 0) {
                laneMap[c.hash] = laneMap[children[0]];
            } else {
                // Walk forward through children-of-children to find any assigned lane
                const visited = new Set();
                const queue = [...(childMap[c.hash] || [])];
                let found = false;
                while (queue.length && !found) {
                    const ch = queue.shift();
                    if (visited.has(ch)) continue;
                    visited.add(ch);
                    if (laneMap[ch] !== undefined) { laneMap[c.hash] = laneMap[ch]; found = true; }
                    else (childMap[ch] || []).forEach(gc => queue.push(gc));
                }
                if (!found) laneMap[c.hash] = laneCount > 0 ? laneCount - 1 : 0;
            }
        });
        if (laneCount === 0) laneCount = 1;

        // Measure branch name widths
        const canvas = document.getElementById('graph');
        if (!canvas) return;
        const tmpCtx = canvas.getContext('2d');
        tmpCtx.font = 'bold 10px Segoe UI';
        let maxNameW = 0;
        localNames.forEach(n => { const w = tmpCtx.measureText(n).width; if (w > maxNameW) maxNameW = w; });
        const graphLeft = maxNameW + 12;

        // Dynamic lane width — fill graph pane if user has resized it wider
        const graphPane = document.getElementById('graph-pane');
        const minCanvasW = graphLeft + laneCount * COL_W + 12;
        const paneW = graphPane ? graphPane.offsetWidth : 0;
        const colW = (paneW > minCanvasW && laneCount > 0)
            ? (paneW - graphLeft - 12) / laneCount
            : COL_W;

        // Helper: is this commit dimmed by HEAD reachability?
        function isDimmed(hash) {
            return showHeadReach && !headReach.has(hash);
        }

        // Assign lane index to each row (needed for HTML and canvas)
        rows.forEach(r => {
            r.lane = r.commit ? (laneMap[r.commit.hash] || 0) : 0;
        });

        // --- Build HTML commit list FIRST (so we can measure heights) ---
        const commitList = document.getElementById('commit-list');
        if (!commitList) return;

        const htmlParts = [];
        // Top padding to align with canvas
        htmlParts.push(`<div style="height:${TOP_PAD - ROW_H/2}px"></div>`);

        rows.forEach((r, ri) => {
            if (r.isGroupLabel) {
                const dim = r.commit ? isDimmed(r.commit.hash) : false;
                const dimCls = dim ? ' dimmed' : '';
                htmlParts.push(`<div class="commit-row${dimCls}" data-row-idx="${ri}"><span class="group-label" data-group-id="${r.groupId}">${escHtml(r.label)}</span></div>`);
                return;
            }

            const c = r.commit;
            const dim = isDimmed(c.hash);
            const sel = c.hash === selectedCommit;
            const dimCls = dim ? ' dimmed' : '';
            const selCls = sel ? ' selected' : '';
            let html = `<div class="commit-row clickable${dimCls}${selCls}" data-hash="${c.hash}" data-row-idx="${ri}"><span class="hash">${escHtml(c.hash)}</span>`;

            // Branch tags
            const tipsHere = branches.filter(b => b.tip === c.hash);
            tipsHere.forEach(t => {
                const tColor = branchColor[t.name] || branchColor[t.name.replace(/^origin\//,'')] || '#888';
                const cls = t.remote ? 'tag tag-remote' : 'tag tag-local';
                html += `<span class="${cls}" style="border-color:${tColor};color:${t.remote ? '#888' : tColor}">${escHtml(t.name)}</span>`;
            });

            // Message
            const msg = c.message.length > 120 ? c.message.substring(0,117)+'...' : c.message;
            html += `<span class="msg">${escHtml(msg)}</span></div>`;
            htmlParts.push(html);

            // Expanded detail for selected commit
            if (sel) {
                const commitUrl = gitData.remoteWebUrl ? `${gitData.remoteWebUrl}/commit/${c.hash}` : '';
                htmlParts.push(`<div class="commit-detail">`);
                if (commitUrl) {
                    htmlParts.push(`<a class="detail-hash" href="${escHtml(commitUrl)}" target="_blank" title="Open on GitHub">${escHtml(c.hash)}</a>`);
                } else {
                    htmlParts.push(`<span class="detail-hash">${escHtml(c.hash)}</span>`);
                }
                htmlParts.push(` <span class="detail-author">${escHtml(c.author || '')}</span>`);
                htmlParts.push(`<span class="detail-date">${escHtml(c.date || '')}</span>`);
                htmlParts.push(`<div class="detail-msg">${escHtml(c.message)}</div>`);
                htmlParts.push(`</div>`);
            }
        });

        commitList.innerHTML = htmlParts.join('');

        // Attach click handlers for group labels (expand/collapse)
        commitList.querySelectorAll('.group-label').forEach(el => {
            el.addEventListener('click', () => {
                const gid = el.getAttribute('data-group-id');
                if (expandedGroups.has(gid)) expandedGroups.delete(gid);
                else expandedGroups.add(gid);
                const c = document.getElementById('graph');
                if (c && c._lastDrawArgs) draw(...c._lastDrawArgs);
            });
        });

        // Attach click handlers for commit rows (select commit)
        commitList.querySelectorAll('.commit-row.clickable').forEach(el => {
            el.addEventListener('click', () => {
                const hash = el.getAttribute('data-hash');
                selectCommit(hash, tips, cMap);
            });
        });

        // --- Measure actual DOM heights for each row ---
        // Each row element has data-row-idx; detail divs push subsequent rows down.
        // We measure offsetTop of each row element to get the true Y center for canvas nodes.
        const pos = {};
        const rowElements = commitList.querySelectorAll('[data-row-idx]');
        const rowYMap = {}; // row index -> Y center
        rowElements.forEach(el => {
            const idx = parseInt(el.getAttribute('data-row-idx'));
            // Y center = top of element + half its height
            rowYMap[idx] = el.offsetTop + el.offsetHeight / 2;
        });

        rows.forEach((r, i) => {
            const yCenter = rowYMap[i] !== undefined ? rowYMap[i] : (TOP_PAD + i * ROW_H);
            pos[r.hash] = { x: graphLeft + r.lane * colW + colW/2, y: yCenter, lane: r.lane };
        });

        rows.forEach(r => {
            if (r.isGroupLabel && r.firstHash) {
                pos[r.firstHash] = pos[r.hash];
                pos[r.lastHash] = pos[r.hash];
            }
        });

        // Canvas setup — height matches the commit list's total height
        const canvasWidth = graphLeft + laneCount * colW + 12;
        const height = Math.max(commitList.scrollHeight, TOP_PAD + rows.length * ROW_H + 40);
        const dpr = window.devicePixelRatio || 1;
        canvas.width = canvasWidth * dpr;
        canvas.height = height * dpr;
        canvas.style.width = canvasWidth + 'px';
        canvas.style.height = height + 'px';
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, canvasWidth, height);

        // Set graph pane width on initial draw (user can resize via drag handle)
        if (graphPane && !graphPane._userResized) graphPane.style.width = canvasWidth + 'px';

        // Draw edges
        function drawEdge(p1, p2, pIdx, dimmed) {
            if (!p1 || !p2) return;
            const crossLane = p1.x !== p2.x;
            const leftward = crossLane && p2.lane < p1.lane;
            const isMajor = crossLane && leftward && pIdx === 0;
            const color = crossLane ? COLORS[Math.max(p1.lane, p2.lane) % COLORS.length] : COLORS[p1.lane % COLORS.length];
            ctx.strokeStyle = crossLane ? color : (pIdx === 0 ? color : '#666');
            ctx.lineWidth = isMajor ? 2.5 : (crossLane ? 1.5 : (pIdx === 0 ? 2 : 1.5));
            let alpha = (crossLane && !isMajor) ? 0.5 : (pIdx === 0 || crossLane ? 0.8 : 0.5);
            if (dimmed) alpha *= 0.25;
            ctx.globalAlpha = alpha;
            if (crossLane && !isMajor) ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            if (!crossLane) {
                ctx.lineTo(p2.x, p2.y);
            } else {
                const midY = (p1.y + p2.y) / 2;
                ctx.bezierCurveTo(p1.x, midY, p2.x, midY, p2.x, p2.y);
            }
            ctx.stroke();
            if (crossLane && !isMajor) ctx.setLineDash([]);
            ctx.globalAlpha = 1;
        }

        // Edges for visible commits
        rows.forEach(r => {
            if (r.isGroupLabel || !r.commit) return;
            const c = r.commit;
            const p1 = pos[r.hash];
            if (!p1) return;
            const dim = isDimmed(c.hash);
            (c.parents||[]).forEach((pFull, pIdx) => {
                const pH = shorten(pFull, cMap);
                let p2 = pos[pH] || pos[pFull];
                drawEdge(p1, p2, pIdx, dim);
            });
        });

        // Edges for collapsed groups
        rows.forEach(r => {
            if (!r.isGroupLabel || !r.lastCommit) return;
            const p1 = pos[r.hash];
            if (!p1) return;
            const dim = r.commit ? isDimmed(r.commit.hash) : false;
            (r.lastCommit.parents||[]).forEach((pFull, pIdx) => {
                const pH = shorten(pFull, cMap);
                let p2 = pos[pH] || pos[pFull];
                drawEdge(p1, p2, pIdx, dim);
            });
        });

        // Collapsed group vertical lines
        rows.forEach(r => {
            if (!r.isGroupLabel || !r.commit) return;
            const p = pos[r.hash];
            if (!p) return;
            const lane = laneMap[r.commit.hash] || 0;
            const color = COLORS[lane % COLORS.length];
            ctx.strokeStyle = color;
            ctx.lineWidth = 2;
            ctx.globalAlpha = isDimmed(r.commit.hash) ? 0.1 : 0.4;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y - ROW_H/2 + 4);
            ctx.lineTo(p.x, p.y + ROW_H/2 - 4);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.globalAlpha = 1;
        });

        // Lane continuity lines
        for (let lane = 0; lane < laneCount; lane++) {
            const laneYs = [];
            rows.forEach(r => {
                if (r.lane === lane) {
                    const p = pos[r.hash];
                    if (p) laneYs.push(p.y);
                }
            });
            if (laneYs.length < 2) continue;
            const laneX = graphLeft + lane * colW + colW / 2;
            const color = COLORS[lane % COLORS.length];
            laneYs.sort((a, b) => a - b);
            for (let i = 0; i < laneYs.length - 1; i++) {
                const gap = laneYs[i + 1] - laneYs[i];
                if (gap > ROW_H * 1.5) {
                    ctx.strokeStyle = color;
                    ctx.lineWidth = 1;
                    ctx.globalAlpha = 0.25;
                    ctx.setLineDash([2, 4]);
                    ctx.beginPath();
                    ctx.moveTo(laneX, laneYs[i] + NODE_R + 2);
                    ctx.lineTo(laneX, laneYs[i + 1] - NODE_R - 2);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.globalAlpha = 1;
                }
            }
        }

        // Ahead/behind lookup
        const abMap = {};
        if (gitData.aheadBehind) gitData.aheadBehind.forEach(a => { abMap[a.branch] = a; });

        // Lane labels
        const laneLabeled = new Set();
        rows.forEach(r => {
            if (r.isGroupLabel || !r.commit) return;
            const lane = laneMap[r.commit.hash] || 0;
            if (laneLabeled.has(lane)) return;
            laneLabeled.add(lane);
            const p = pos[r.hash];
            if (!p) return;
            const name = localNames[lane] || '';
            if (!name) return;
            const color = COLORS[lane % COLORS.length];
            ctx.font = 'bold 10px Segoe UI';
            ctx.textAlign = 'right';
            ctx.fillStyle = color;
            ctx.fillText(name, graphLeft - 6, p.y + 3);
            const ab = abMap[name];
            if (ab && (ab.ahead > 0 || ab.behind > 0)) {
                ctx.font = '9px Consolas';
                let abText = '';
                if (ab.ahead > 0) abText += '\u2191' + ab.ahead;
                if (ab.behind > 0) abText += (abText ? ' ' : '') + '\u2193' + ab.behind;
                ctx.fillStyle = ab.behind > 0 ? '#f14c4c' : '#4fc1ff';
                ctx.fillText(abText, graphLeft - 6, p.y + 14);
            }
            ctx.textAlign = 'left';
        });

        // Draw nodes
        rows.forEach(r => {
            const p = pos[r.hash];
            if (!p) return;
            const dim = r.commit ? isDimmed(r.commit.hash) : false;

            if (r.isGroupLabel) {
                const lane = r.commit ? (laneMap[r.commit.hash]||0) : 0;
                const color = COLORS[lane % COLORS.length];
                ctx.fillStyle = color;
                ctx.globalAlpha = dim ? 0.15 : 0.5;
                ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
                ctx.globalAlpha = 1;
                return;
            }

            const c = r.commit;
            const lane = laneMap[c.hash] || 0;
            const color = COLORS[lane % COLORS.length];
            const isTip = tips.has(c.hash);
            const isHead = c.hash === headHash;
            const isMerge = (c.parents||[]).length > 1;
            const isSelected = c.hash === selectedCommit;

            // Selection highlight ring
            if (isSelected) {
                ctx.beginPath();
                ctx.arc(p.x, p.y, NODE_R + 5, 0, Math.PI * 2);
                ctx.strokeStyle = '#569cd6';
                ctx.lineWidth = 2;
                ctx.globalAlpha = 0.8;
                ctx.stroke();
                ctx.globalAlpha = 1;
            }

            const rad = isTip ? NODE_R+2 : (isMerge ? NODE_R+1 : NODE_R);
            ctx.globalAlpha = dim ? 0.25 : 1;
            ctx.beginPath();
            ctx.arc(p.x, p.y, rad, 0, Math.PI*2);
            ctx.fillStyle = isHead ? '#f0f000' : (isTip ? color : '#aaa');
            ctx.fill();
            if (isHead || isTip) {
                ctx.strokeStyle = isHead ? '#fff' : 'rgba(255,255,255,0.5)';
                ctx.lineWidth = isHead ? 2 : 1.5;
                ctx.stroke();
            }
            ctx.globalAlpha = 1;
        });

        // Store for canvas click handler
        canvas._rows = rows;
        canvas._pos = pos;
        canvas._tips = tips;
        canvas._cMap = cMap;
        } catch(e) { console.error('draw() ERROR:', e); }
    }

    // Select a commit — update highlight, expand detail, set HEAD if branch tip
    function selectCommit(hash, tips, cMap) {
        selectedCommit = (selectedCommit === hash) ? null : hash; // toggle
        // If the selected commit is a branch tip, also set it as visual HEAD
        if (selectedCommit && tips && tips.has(hash) && dotNetRef) {
            dotNetRef.invokeMethodAsync('SetViewHead', hash);
            return; // SetViewHead will trigger a full redraw
        }
        // Otherwise just redraw locally
        const c = document.getElementById('graph');
        if (c && c._lastDrawArgs) draw(...c._lastDrawArgs);
    }

    function escHtml(s) {
        return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    // Click handler on canvas — group nodes toggle expand, commit nodes select
    function initClickHandler() {
        const canvas = document.getElementById('graph');
        if (!canvas || canvas._clickHandlerAttached) return;
        canvas._clickHandlerAttached = true;
        canvas.style.cursor = 'default';
        canvas.addEventListener('click', function(e) {
            if (!this._rows) return;
            const rect = this.getBoundingClientRect();
            const mx = e.clientX - rect.left, my = e.clientY - rect.top;
            for (const r of this._rows) {
                const p = this._pos[r.hash];
                if (!p) continue;
                const hitR = r.isGroupLabel ? 8 : 10;
                if (mx >= p.x - hitR && mx <= p.x + hitR && my >= p.y - hitR && my <= p.y + hitR) {
                    if (r.isGroupLabel) {
                        if (expandedGroups.has(r.groupId)) expandedGroups.delete(r.groupId);
                        else expandedGroups.add(r.groupId);
                        if (this._lastDrawArgs) draw(...this._lastDrawArgs);
                    } else if (r.commit) {
                        selectCommit(r.commit.hash, this._tips, this._cMap);
                    }
                    return;
                }
            }
        });
        // Pointer cursor on hover over nodes
        canvas.addEventListener('mousemove', function(e) {
            if (!this._rows) return;
            const rect = this.getBoundingClientRect();
            const mx = e.clientX - rect.left, my = e.clientY - rect.top;
            let over = false;
            for (const r of this._rows) {
                const p = this._pos[r.hash];
                if (!p) continue;
                const hitR = r.isGroupLabel ? 8 : 10;
                if (mx >= p.x - hitR && mx <= p.x + hitR && my >= p.y - hitR && my <= p.y + hitR) {
                    over = true; break;
                }
            }
            this.style.cursor = over ? 'pointer' : 'default';
        });
    }

    // Synchronized vertical scrolling between panes
    function initScrollSync() {
        const graphPane = document.getElementById('graph-pane');
        const commitPane = document.getElementById('commit-pane');
        if (!graphPane || !commitPane || graphPane._scrollSynced) return;
        graphPane._scrollSynced = true;
        let syncing = false;
        graphPane.addEventListener('scroll', () => {
            if (syncing) return;
            syncing = true;
            commitPane.scrollTop = graphPane.scrollTop;
            syncing = false;
        });
        commitPane.addEventListener('scroll', () => {
            if (syncing) return;
            syncing = true;
            graphPane.scrollTop = commitPane.scrollTop;
            syncing = false;
        });
    }

    // Drag-to-resize handle
    function initResizeHandle() {
        const handle = document.getElementById('resize-handle');
        const graphPane = document.getElementById('graph-pane');
        if (!handle || !graphPane || handle._resizeAttached) return;
        handle._resizeAttached = true;

        let dragging = false;
        let startX, startW;

        handle.addEventListener('mousedown', (e) => {
            dragging = true;
            startX = e.clientX;
            startW = graphPane.offsetWidth;
            graphPane._userResized = true;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            const delta = e.clientX - startX;
            const newW = Math.max(100, startW + delta);
            graphPane.style.width = newW + 'px';
            const c = document.getElementById('graph');
            if (c && c._lastDrawArgs) draw(...c._lastDrawArgs);
        });

        document.addEventListener('mouseup', () => {
            if (!dragging) return;
            dragging = false;
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
        });
    }

    return {
        draw: function(gitData, filterMode, overrideHead) {
            const canvas = document.getElementById('graph');
            if (canvas) canvas._lastDrawArgs = [gitData, filterMode, overrideHead];
            draw(gitData, filterMode, overrideHead);
            initClickHandler();
            initScrollSync();
            initResizeHandle();
        },
        setDotNetRef: function(ref) {
            dotNetRef = ref;
        },
        clearExpanded: function() {
            expandedGroups.clear();
        }
    };
})();
