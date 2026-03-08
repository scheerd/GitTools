// GitTools graph renderer — ported from the original index.html canvas logic.
// Called from Blazor via JS interop: gitGraph.draw(gitData, filterMode, expandAll)

window.gitGraph = (function () {
    const COLORS = [
        '#ffffff','#4ec9b0','#dcdcaa','#ce9178','#c586c0',
        '#4fc1ff','#d16969','#6a9955','#b5cea8','#d7ba7d'
    ];
    const NODE_R = 4;
    const COL_W = 18;
    const ROW_H = 22;
    const LEFT_PAD = 16;
    const TOP_PAD = 10;

    let expandedGroups = new Set();

    function shorten(hash, map) {
        const s = hash.substring(0, 7);
        return map[s] ? s : hash;
    }

    function roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x+r,y); ctx.lineTo(x+w-r,y);
        ctx.quadraticCurveTo(x+w,y,x+w,y+r); ctx.lineTo(x+w,y+h-r);
        ctx.quadraticCurveTo(x+w,y+h,x+w-r,y+h); ctx.lineTo(x+r,y+h);
        ctx.quadraticCurveTo(x,y+h,x,y+h-r); ctx.lineTo(x,y+r);
        ctx.quadraticCurveTo(x,y,x+r,y);
        ctx.closePath();
    }

    function draw(gitData, filterMode, expandAll) {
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

        // Reachability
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
            } else if (expandAll || expandedGroups.has(n.id)) {
                n.commits.forEach(c => rows.push({hash: c.hash, commit: c}));
                rows.push({isGroupLabel: true, groupId: n.id, groupCount: n.commits.length, label: `collapse ${n.commits.length} commits`, hash: '_collapse_'+n.id, parentLane: null});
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
        commits.forEach(c => { if (laneMap[c.hash] === undefined) laneMap[c.hash] = 0; });
        if (laneCount === 0) laneCount = 1;

        // Measure branch name widths
        const canvas = document.getElementById('graph');
        if (!canvas) return;
        const tmpCtx = canvas.getContext('2d');
        tmpCtx.font = 'bold 10px Segoe UI';
        let maxNameW = 0;
        localNames.forEach(n => { const w = tmpCtx.measureText(n).width; if (w > maxNameW) maxNameW = w; });
        const graphLeft = maxNameW + 12;

        // Positions
        const pos = {};
        rows.forEach((r, i) => {
            const lane = r.commit ? (laneMap[r.commit.hash] || 0) : 0;
            r.lane = lane;
            pos[r.hash] = { x: graphLeft + lane * COL_W + COL_W/2, y: TOP_PAD + i * ROW_H, lane };
        });

        rows.forEach(r => {
            if (r.isGroupLabel && r.firstHash) {
                pos[r.firstHash] = pos[r.hash];
                pos[r.lastHash] = pos[r.hash];
            }
        });

        // Canvas setup
        const labelX = graphLeft + laneCount * COL_W + 12;
        const width = labelX + 700;
        const height = TOP_PAD + rows.length * ROW_H + 40;
        const dpr = window.devicePixelRatio || 1;
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        // Draw edges
        function drawEdge(p1, p2, pIdx) {
            if (!p1 || !p2) return;
            const crossLane = p1.x !== p2.x;
            const leftward = crossLane && p2.lane < p1.lane;
            const isMajor = crossLane && leftward && pIdx === 0;
            const color = crossLane ? COLORS[Math.max(p1.lane, p2.lane) % COLORS.length] : COLORS[p1.lane % COLORS.length];
            ctx.strokeStyle = crossLane ? color : (pIdx === 0 ? color : '#666');
            ctx.lineWidth = isMajor ? 2.5 : (crossLane ? 1.5 : (pIdx === 0 ? 2 : 1.5));
            ctx.globalAlpha = (crossLane && !isMajor) ? 0.5 : (pIdx === 0 || crossLane ? 0.8 : 0.5);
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
            (c.parents||[]).forEach((pFull, pIdx) => {
                const pH = shorten(pFull, cMap);
                let p2 = pos[pH] || pos[pFull];
                drawEdge(p1, p2, pIdx);
            });
        });

        // Edges for collapsed groups
        rows.forEach(r => {
            if (!r.isGroupLabel || !r.lastCommit) return;
            const p1 = pos[r.hash];
            if (!p1) return;
            (r.lastCommit.parents||[]).forEach((pFull, pIdx) => {
                const pH = shorten(pFull, cMap);
                let p2 = pos[pH] || pos[pFull];
                drawEdge(p1, p2, pIdx);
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
            ctx.globalAlpha = 0.4;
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
            const laneX = graphLeft + lane * COL_W + COL_W / 2;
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

        // Nodes and labels
        rows.forEach(r => {
            const p = pos[r.hash];
            if (!p) return;

            if (r.isGroupLabel) {
                const lane = r.commit ? (laneMap[r.commit.hash]||0) : 0;
                const color = COLORS[lane % COLORS.length];
                ctx.fillStyle = color;
                ctx.globalAlpha = 0.5;
                ctx.fillRect(p.x - 4, p.y - 4, 8, 8);
                ctx.globalAlpha = 1;
                ctx.fillStyle = '#666';
                ctx.font = '10px Segoe UI';
                ctx.textAlign = 'left';
                ctx.fillText(r.label, labelX, p.y + 3);
                r._clickX = labelX; r._clickY = p.y - 8; r._clickW = 200; r._clickH = 16;
                r._dotX = p.x - 8; r._dotY = p.y - 8; r._dotW = 16; r._dotH = 16;
                return;
            }

            const c = r.commit;
            const lane = laneMap[c.hash] || 0;
            const color = COLORS[lane % COLORS.length];
            const isTip = tips.has(c.hash);
            const isHead = c.hash === gitData.headCommit;
            const isMerge = (c.parents||[]).length > 1;

            const rad = isTip ? NODE_R+2 : (isMerge ? NODE_R+1 : NODE_R);
            ctx.beginPath();
            ctx.arc(p.x, p.y, rad, 0, Math.PI*2);
            ctx.fillStyle = isHead ? '#f0f000' : (isTip ? color : '#aaa');
            ctx.fill();
            if (isHead || isTip) {
                ctx.strokeStyle = isHead ? '#fff' : 'rgba(255,255,255,0.5)';
                ctx.lineWidth = isHead ? 2 : 1.5;
                ctx.stroke();
            }

            ctx.fillStyle = '#dcdcaa';
            ctx.font = '11px Consolas';
            ctx.textAlign = 'left';
            ctx.fillText(c.hash, labelX, p.y + 4);

            let tagX = labelX + 62;
            const tipsHere = branches.filter(b => b.tip === c.hash);
            tipsHere.forEach(t => {
                const tColor = branchColor[t.name] || branchColor[t.name.replace(/^origin\//,'')] || '#888';
                const label = t.name;
                ctx.font = 'bold 10px Segoe UI';
                const tw = ctx.measureText(label).width + 10;
                ctx.fillStyle = t.remote ? '#2a2a2a' : '#1e3a5f';
                ctx.strokeStyle = tColor;
                ctx.lineWidth = 1;
                roundRect(ctx, tagX, p.y - 8, tw, 16, 3);
                ctx.fill(); ctx.stroke();
                ctx.fillStyle = t.remote ? '#888' : tColor;
                ctx.fillText(label, tagX + 5, p.y + 3);
                tagX += tw + 4;
            });

            const msg = c.message.length > 90 ? c.message.substring(0,87)+'...' : c.message;
            ctx.fillStyle = '#777';
            ctx.font = '11px Segoe UI';
            ctx.fillText(msg, tagX + 4, p.y + 4);
        });

        // Store rows for click handler
        canvas._rows = rows;
        canvas._pos = pos;
    }

    // Click handler for expand/collapse groups
    function initClickHandler() {
        const canvas = document.getElementById('graph');
        if (!canvas || canvas._clickHandlerAttached) return;
        canvas._clickHandlerAttached = true;
        canvas.addEventListener('click', function(e) {
            if (!this._rows) return;
            const rect = this.getBoundingClientRect();
            const mx = e.clientX - rect.left, my = e.clientY - rect.top;
            for (const r of this._rows) {
                if (!r.isGroupLabel) continue;
                if ((r._clickX && mx >= r._clickX && mx <= r._clickX+r._clickW && my >= r._clickY && my <= r._clickY+r._clickH) ||
                    (r._dotX && mx >= r._dotX && mx <= r._dotX+r._dotW && my >= r._dotY && my <= r._dotY+r._dotH)) {
                    if (expandedGroups.has(r.groupId)) expandedGroups.delete(r.groupId);
                    else expandedGroups.add(r.groupId);
                    // Notify Blazor to redraw — re-invoke with same params
                    if (canvas._lastDrawArgs) {
                        draw(...canvas._lastDrawArgs);
                    }
                    return;
                }
            }
        });
    }

    return {
        draw: function(gitData, filterMode, expandAll) {
            // Store args for click-triggered redraws
            const canvas = document.getElementById('graph');
            if (canvas) canvas._lastDrawArgs = [gitData, filterMode, expandAll];
            draw(gitData, filterMode, expandAll);
            initClickHandler();
        },
        clearExpanded: function() {
            expandedGroups.clear();
        }
    };
})();
