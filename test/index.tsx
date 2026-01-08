
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleGenAI } from "@google/genai";
import { 
  Trophy, 
  Map as MapIcon, 
  Users, 
  Plus, 
  Settings, 
  Edit2, 
  Check, 
  X, 
  Bird, 
  Image as ImageIcon, 
  Trash2, 
  Link as LinkIcon,
  UploadCloud,
  Navigation,
  Target,
  Info,
  Download,
  FileUp,
  Database,
  Share2,
  Copy
} from 'lucide-react';

// Initialize Gemini with the API key from environment variables
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

// Constants
const GOAL_KM = 1000; 
const PLACEHOLDER_MAP = "https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&q=80&w=2070";

interface Team {
  id: string;
  name: string;
  totalKm: number;
  color: string;
}

interface Landmark {
  id: string;
  name: string;
  progress: number;
  icon: string;
}

interface PathPoint {
  x: number;
  y: number;
}

const DEFAULT_PATH_POINTS: PathPoint[] = [
  { x: 150, y: 250 }, 
  { x: 150, y: 100 }, { x: 350, y: 80 }, { x: 400, y: 80 }, 
  { x: 450, y: 80 }, { x: 650, y: 100 }, { x: 650, y: 250 }, 
  { x: 650, y: 400 }, { x: 450, y: 420 }, { x: 400, y: 420 }, 
  { x: 350, y: 420 }, { x: 150, y: 400 }, { x: 150, y: 250 } 
];

const DEFAULT_LANDMARKS: Landmark[] = [
  { id: '1', name: "起點碼頭", progress: 0, icon: "⚓" },
  { id: '2', name: "海妖灣", progress: 0.2, icon: "🧜‍♀️" },
  { id: '3', name: "翡翠雨林", progress: 0.4, icon: "🌿" },
  { id: '4', name: "黑曜石火山", progress: 0.6, icon: "🌋" },
  { id: '5', name: "迴聲鐘乳石洞", progress: 0.8, icon: "💎" },
  { id: '6', name: "極樂沙灘", progress: 0.95, icon: "🏖️" },
  { id: '7', name: "勝利廣場", progress: 1.0, icon: "🏆" }
];

const COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];

const App: React.FC = () => {
  // Persistence
  const [teams, setTeams] = useState<Team[]>(() => {
    const saved = localStorage.getItem('herun_teams_v19.2');
    return saved ? JSON.parse(saved) : [
      { id: 't1', name: '管理部', totalKm: 0, color: '#ef4444' },
      { id: 't2', name: '資訊部', totalKm: 0, color: '#3b82f6' },
      { id: 't3', name: '財務部', totalKm: 0, color: '#10b981' },
      { id: 't4', name: '企劃部', totalKm: 0, color: '#f59e0b' }
    ];
  });

  const [landmarks, setLandmarks] = useState<Landmark[]>(() => {
    const saved = localStorage.getItem('herun_landmarks_v19.2');
    return saved ? JSON.parse(saved) : DEFAULT_LANDMARKS;
  });

  const [pathPoints, setPathPoints] = useState<PathPoint[]>(() => {
    const saved = localStorage.getItem('herun_path_v19.2');
    return saved ? JSON.parse(saved) : DEFAULT_PATH_POINTS;
  });

  const [mapBg, setMapBg] = useState<string>(() => localStorage.getItem('herun_mapbg_v19.2') || PLACEHOLDER_MAP);
  const [bgScale, setBgScale] = useState<number>(() => parseFloat(localStorage.getItem('herun_bgscale_v19.2') || "1.0"));
  const [bgOffset, setBgOffset] = useState(() => {
    const saved = localStorage.getItem('herun_bgoffset_v19.2');
    return saved ? JSON.parse(saved) : { x: 0, y: 0 };
  });

  // UI State
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [kmInput, setKmInput] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiMessage, setAiMessage] = useState<string>("和潤夥伴，準備好開始您的冒險了嗎？分享連結給隊友來同步進度吧！");
  const [isDesignMode, setIsDesignMode] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [editKmValue, setEditKmValue] = useState<string>('');
  const [newTeamName, setNewTeamName] = useState('');
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  
  // Dragging State
  const [dragType, setDragType] = useState<'point' | 'moveAll' | 'rotate' | null>(null);
  const [draggedPointIndex, setDraggedPointIndex] = useState<number | null>(null);
  const [dragStartPos, setDragStartPos] = useState({ x: 0, y: 0 });
  
  const pathRef = useRef<SVGPathElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [pathLength, setPathLength] = useState(0);

  // URL Sharing Logic (Professional Sync)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedData = params.get('sync');
    if (sharedData) {
      try {
        const decoded = JSON.parse(atob(sharedData));
        if (confirm("偵測到新的賽事同步數據，是否要更新本地進度？")) {
          if (decoded.teams) setTeams(decoded.teams);
          if (decoded.landmarks) setLandmarks(decoded.landmarks);
          if (decoded.pathPoints) setPathPoints(decoded.pathPoints);
          if (decoded.mapBg) setMapBg(decoded.mapBg);
          // Clean URL
          window.history.replaceState({}, document.title, window.location.pathname);
          setAiMessage("同步成功！數據已更新至最新狀態。");
        }
      } catch (e) {
        console.error("Sync data invalid");
      }
    }
  }, []);

  const generateShareUrl = () => {
    const data = { teams, landmarks, pathPoints, mapBg };
    const encoded = btoa(JSON.stringify(data));
    const url = `${window.location.origin}${window.location.pathname}?sync=${encoded}`;
    setShareUrl(url);
    setShowShareModal(true);
  };

  // Auto Save
  useEffect(() => { localStorage.setItem('herun_teams_v19.2', JSON.stringify(teams)); }, [teams]);
  useEffect(() => { localStorage.setItem('herun_landmarks_v19.2', JSON.stringify(landmarks)); }, [landmarks]);
  useEffect(() => { localStorage.setItem('herun_path_v19.2', JSON.stringify(pathPoints)); }, [pathPoints]);
  useEffect(() => { localStorage.setItem('herun_mapbg_v19.2', mapBg); }, [mapBg]);
  useEffect(() => { localStorage.setItem('herun_bgscale_v19.2', bgScale.toString()); }, [bgScale]);
  useEffect(() => { localStorage.setItem('herun_bgoffset_v19.2', JSON.stringify(bgOffset)); }, [bgOffset]);

  // Data Backup Logic
  const exportData = () => {
    const data = { teams, landmarks, pathPoints, mapBg, bgScale, bgOffset };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `HerunQuest_Backup_${new Date().toISOString().split('T')[0]}.json`;
    link.click();
  };

  const importData = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (re) => {
        try {
          const data = JSON.parse(re.target?.result as string);
          if (data.teams) setTeams(data.teams);
          if (data.landmarks) setLandmarks(data.landmarks);
          if (data.pathPoints) setPathPoints(data.pathPoints);
          if (data.mapBg) setMapBg(data.mapBg);
          alert("數據還原成功！");
        } catch (err) {
          alert("無效的備份檔案格式。");
        }
      };
      reader.readAsText(file);
    }
  };

  // Helper to convert Google Drive sharing link to direct image link
  const convertDriveLink = (url: string) => {
    if (!url.includes('drive.google.com')) return url;
    try {
      const matchD = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
      if (matchD && matchD[1]) return `https://drive.google.com/uc?export=view&id=${matchD[1]}`;
      const matchID = url.match(/id=([a-zA-Z0-9_-]+)/);
      if (matchID && matchID[1]) return `https://drive.google.com/uc?export=view&id=${matchID[1]}`;
      return url;
    } catch (e) { return url; }
  };

  // Added handleFileUpload to handle image selection for the map background
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (re) => {
        const result = re.target?.result as string;
        if (result) setMapBg(result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleMapUrlChange = (newUrl: string) => {
    setMapBg(convertDriveLink(newUrl));
  };

  const updateLength = () => {
    if (pathRef.current) {
      const len = pathRef.current.getTotalLength();
      if (len > 0) setPathLength(len);
    }
  };

  useEffect(() => {
    updateLength();
    const timer = setTimeout(updateLength, 100);
    return () => clearTimeout(timer);
  }, [pathPoints, isDesignMode]);

  const pathCenter = useMemo(() => {
    const sumX = pathPoints.reduce((acc, p) => acc + p.x, 0);
    const sumY = pathPoints.reduce((acc, p) => acc + p.y, 0);
    return { x: sumX / pathPoints.length, y: sumY / pathPoints.length };
  }, [pathPoints]);

  const getMousePos = (e: React.MouseEvent | MouseEvent) => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const svg = svgRef.current;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    return pt.matrixTransform(ctm.inverse());
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!dragType) return;
      const { x, y } = getMousePos(e);
      if (dragType === 'point' && draggedPointIndex !== null) {
        setPathPoints(prev => {
          const next = [...prev];
          next[draggedPointIndex] = { x, y };
          if (draggedPointIndex === 0) next[12] = { x, y };
          if (draggedPointIndex === 12) next[0] = { x, y };
          return next;
        });
      } else if (dragType === 'moveAll') {
        const dx = x - dragStartPos.x;
        const dy = y - dragStartPos.y;
        setPathPoints(prev => prev.map(p => ({ x: p.x + dx, y: p.y + dy })));
        setDragStartPos({ x, y });
      } else if (dragType === 'rotate') {
        const angle1 = Math.atan2(dragStartPos.y - pathCenter.y, dragStartPos.x - pathCenter.x);
        const angle2 = Math.atan2(y - pathCenter.y, x - pathCenter.x);
        const da = angle2 - angle1;
        const cos = Math.cos(da);
        const sin = Math.sin(da);
        setPathPoints(prev => prev.map(p => ({
          x: pathCenter.x + (p.x - pathCenter.x) * cos - (p.y - pathCenter.y) * sin,
          y: pathCenter.y + (p.x - pathCenter.x) * sin + (p.y - pathCenter.y) * cos
        })));
        setDragStartPos({ x, y });
      }
    };
    const handleMouseUp = () => setDragType(null);
    if (dragType) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [dragType, draggedPointIndex, dragStartPos, pathCenter]);

  const generatePathData = (points: PathPoint[]) => {
    if (points.length < 13) return "";
    return `M ${points[0].x},${points[0].y} 
            C ${points[1].x},${points[1].y} ${points[2].x},${points[2].y} ${points[3].x},${points[3].y} 
            C ${points[4].x},${points[4].y} ${points[5].x},${points[5].y} ${points[6].x},${points[6].y} 
            C ${points[7].x},${points[7].y} ${points[8].x},${points[8].y} ${points[9].x},${points[9].y} 
            C ${points[10].x},${points[10].y} ${points[11].x},${points[11].y} ${points[12].x},${points[12].y}`;
  };

  const getPointOnPath = (progress: number) => {
    if (!pathRef.current) return pathPoints[0] || { x: 400, y: 250 };
    const len = pathRef.current.getTotalLength() || pathLength;
    const capped = Math.min(Math.max(progress, 0), 1);
    const pt = pathRef.current.getPointAtLength(capped * len);
    return { x: pt.x, y: pt.y };
  };

  const handleUpdateKm = async (type: 'add' | 'edit') => {
    const teamId = type === 'add' ? selectedTeamId : editingTeamId;
    if (!teamId) return;
    const val = parseFloat(type === 'add' ? kmInput : editKmValue);
    if (isNaN(val)) return;
    setTeams(prev => prev.map(t => {
      if (t.id === teamId) {
        const nextKm = Math.max(0, type === 'add' ? t.totalKm + val : val);
        return { ...t, totalKm: nextKm };
      }
      return t;
    }));
    if (type === 'add') {
      setKmInput('');
      const team = teams.find(t => t.id === teamId)!;
      generateAiUpdate(team, val);
    } else {
      setEditingTeamId(null);
    }
    setTimeout(updateLength, 100);
  };

  // Uses gemini-3-flash-preview for text generation tasks
  const generateAiUpdate = async (team: Team, added: number) => {
    setIsGenerating(true);
    const total = team.totalKm + added;
    const progress = Math.min(total / GOAL_KM, 1);
    const landmark = [...landmarks].reverse().find(l => progress >= l.progress) || landmarks[0];
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `和潤健走大賽。${team.name}目前累積 ${total}km。剛新增了 ${added}km，靠近 ${landmark.name}。請說一句鼓勵的話，強調「步步踏實、共享共榮」。`,
      });
      // Correctly access the .text property from the response
      setAiMessage(response.text || "每一小步都是通往勝利的一大步！");
    } catch (e) {
      setAiMessage(`${team.name} 正以驚人的速度向 ${landmark.name} 挺進！`);
    } finally {
      setIsGenerating(false);
    }
  };

  const addNewTeam = () => {
    if (!newTeamName.trim()) return;
    const newTeam: Team = {
      id: `team-${Date.now()}`,
      name: newTeamName,
      totalKm: 0,
      color: COLORS[teams.length % COLORS.length]
    };
    setTeams(prev => [...prev, newTeam]);
    setNewTeamName('');
  };

  return (
    <div className={`min-h-screen bg-[#f8fafc] text-slate-900 pb-20 font-sans ${dragType ? 'select-none' : ''}`}>
      {/* Navbar */}
      <nav className="bg-white/80 backdrop-blur-md border-b border-slate-200 sticky top-0 z-[100] px-8 py-4 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-4">
          <div className="bg-[#005c97] p-2.5 rounded-xl text-white shadow-lg"><MapIcon size={24} /></div>
          <div>
            <h1 className="text-xl font-black text-[#005c97] tracking-tighter">和潤企業 • 雲端大賽</h1>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest italic">Virtual Island Journey</p>
          </div>
        </div>
        <div className="flex gap-4">
          <button 
            onClick={generateShareUrl}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs uppercase bg-emerald-500 text-white hover:bg-emerald-600 transition-all shadow-md active:scale-95"
          >
            <Share2 size={16} /> 分享賽況
          </button>
          <button 
            onClick={() => setIsDesignMode(!isDesignMode)}
            className={`flex items-center gap-2 px-6 py-2.5 rounded-xl font-bold text-xs uppercase transition-all shadow-sm ${isDesignMode ? 'bg-orange-500 text-white' : 'bg-slate-900 text-white hover:bg-[#005c97]'}`}
          >
            {isDesignMode ? <Check size={16} /> : <Settings size={16} />}
            {isDesignMode ? "保存配置" : "地圖設計"}
          </button>
        </div>
      </nav>

      <main className="max-w-[1600px] mx-auto p-8 grid grid-cols-1 xl:grid-cols-12 gap-10">
        {/* Map Column */}
        <div className="xl:col-span-8 space-y-8">
          <div className="map-container relative bg-white rounded-[4rem] shadow-2xl border-[12px] border-white h-[750px] overflow-hidden">
            <div className="absolute inset-0 z-0 bg-slate-50 flex items-center justify-center">
              <img 
                src={mapBg} 
                style={{ transform: `scale(${bgScale}) translate(${bgOffset.x}px, ${bgOffset.y}px)`, width: '100%', height: '100%', objectFit: 'contain' }} 
              />
            </div>

            <svg ref={svgRef} viewBox="0 0 800 500" className="w-full h-full relative z-10 overflow-visible drop-shadow-2xl">
              <path ref={pathRef} d={generatePathData(pathPoints)} fill="none" stroke="#005c97" strokeWidth="22" strokeOpacity="0.08" strokeLinecap="round" />
              <path d={generatePathData(pathPoints)} fill="none" stroke="#005c97" strokeWidth="2" strokeDasharray="8 10" strokeOpacity="0.3" />

              {landmarks.map(l => {
                const pos = getPointOnPath(l.progress);
                return (
                  <g key={l.id} className="pointer-events-none">
                    <circle cx={pos.x} cy={pos.y} r="15" fill="white" stroke="#005c97" strokeWidth="2.5" className="shadow-sm" />
                    <text x={pos.x} y={pos.y + 5} textAnchor="middle" fontSize="14">{l.icon}</text>
                    <text x={pos.x} y={pos.y - 25} textAnchor="middle" fontSize="10" className="font-bold fill-[#005c97]">{l.name}</text>
                  </g>
                );
              })}

              {teams.map(t => {
                const pos = getPointOnPath(t.totalKm / GOAL_KM);
                return (
                  <g key={t.id} className="transition-transform duration-1000 ease-in-out" style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}>
                    <circle r="20" fill={t.color} stroke="white" strokeWidth="4" className="drop-shadow-lg" />
                    <text y="40" textAnchor="middle" fontSize="12" className="font-black fill-slate-800 drop-shadow-sm">{t.name}</text>
                  </g>
                );
              })}

              {isDesignMode && (
                <g>
                  <circle cx={pathCenter.x} cy={pathCenter.y - 120} r="14" fill="#f97316" stroke="white" strokeWidth="3" onMouseDown={(e) => { setDragType('rotate'); setDragStartPos(getMousePos(e)); e.stopPropagation(); }} />
                  <circle cx={pathCenter.x} cy={pathCenter.y} r="35" fill="rgba(249,115,22,0.1)" stroke="#f97316" strokeWidth="2" strokeDasharray="4" onMouseDown={(e) => { setDragType('moveAll'); setDragStartPos(getMousePos(e)); e.stopPropagation(); }} />
                  {pathPoints.map((p, i) => (
                    <circle key={i} cx={p.x} cy={p.y} r="12" fill={i % 3 === 0 ? "#f97316" : "white"} stroke="#1e293b" strokeWidth="2.5" onMouseDown={(e) => { setDragType('point'); setDraggedPointIndex(i); e.stopPropagation(); }} />
                  ))}
                </g>
              )}
            </svg>

            <div className="absolute top-10 left-10 z-30 bg-white/95 backdrop-blur-xl p-6 rounded-[2.5rem] shadow-2xl border border-slate-100 flex items-center gap-5 max-w-[380px] animate-in slide-in-from-left-4">
              <div className="bg-[#005c97] text-white p-3 rounded-2xl"><Bird size={24} /></div>
              <div className="flex-1">
                <span className="text-[9px] font-black text-[#005c97] uppercase tracking-tighter">領航導師 AI</span>
                <p className="text-slate-800 text-xs font-bold leading-tight mt-1">"{isGenerating ? "正在同步數據..." : aiMessage}"</p>
              </div>
            </div>
          </div>

          {!isDesignMode && (
            <div className="bg-white rounded-[3.5rem] p-10 shadow-xl border border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-10">
              <div className="space-y-6">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-2 flex items-center gap-2"><Navigation size={12}/> 第一步：選擇參賽分部</label>
                <div className="grid grid-cols-2 gap-4">
                  {teams.map(t => (
                    <button key={t.id} onClick={() => setSelectedTeamId(t.id)} className={`p-5 rounded-3xl border-2 transition-all text-left group ${selectedTeamId === t.id ? 'border-[#005c97] bg-blue-50' : 'border-slate-100 bg-slate-50 hover:border-slate-200'}`}>
                      <span className="font-black text-sm block group-hover:scale-105 transition-transform">{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-6">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-2">第二步：輸入新增里程 (KM)</label>
                <div className="relative">
                   <input type="number" step="0.1" value={kmInput} onChange={(e) => setKmInput(e.target.value)} className="w-full bg-slate-50 border-0 rounded-3xl px-8 py-7 font-mono text-5xl font-black text-[#005c97] focus:ring-4 focus:ring-blue-100 transition-all outline-none" placeholder="0.0" />
                   <div className="absolute right-8 top-1/2 -translate-y-1/2 text-slate-300 font-bold">KM</div>
                </div>
                <button onClick={() => handleUpdateKm('add')} className="w-full bg-[#005c97] text-white font-black py-6 rounded-3xl text-lg uppercase tracking-widest shadow-xl hover:bg-slate-900 transition-all">回報進度</button>
              </div>
            </div>
          )}

          {isDesignMode && (
            <div className="bg-orange-50/90 rounded-[3.5rem] p-10 border-2 border-orange-200 shadow-xl space-y-8 animate-in zoom-in-95">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-white p-8 rounded-[2.5rem] space-y-6 shadow-sm">
                  <h3 className="font-black flex items-center gap-3 text-orange-600"><UploadCloud size={20} /> 地圖底圖管理</h3>
                  <div className="space-y-4">
                    <label className="block w-full text-center bg-orange-500 text-white py-4 rounded-2xl cursor-pointer font-bold text-sm">
                      從電腦上傳圖片
                      <input type="file" className="hidden" accept="image/*" onChange={handleFileUpload} />
                    </label>
                    <div className="flex items-center gap-3 bg-slate-50 p-4 rounded-xl border border-slate-100">
                      <LinkIcon size={14} className="text-slate-400" />
                      <input type="text" value={mapBg.length > 50 ? '雲端連結' : mapBg} onChange={(e) => handleMapUrlChange(e.target.value)} placeholder="貼上 Google Drive 連結..." className="bg-transparent border-0 flex-1 font-bold text-xs outline-none" />
                    </div>
                  </div>
                </div>
                <div className="bg-white p-8 rounded-[2.5rem] space-y-4 shadow-sm">
                  <h3 className="font-black flex items-center gap-3 text-orange-600"><Target size={20} /> 里程點校準</h3>
                  <div className="max-h-[160px] overflow-y-auto space-y-3 pr-2 custom-scrollbar">
                    {landmarks.map(l => (
                      <div key={l.id} className="flex justify-between items-center text-[10px] font-bold">
                        <span className="w-20 truncate">{l.icon} {l.name}</span>
                        <input type="range" min="0" max="1" step="0.01" value={l.progress} onChange={(e) => setLandmarks(prev => prev.map(lm => lm.id === l.id ? {...lm, progress: parseFloat(e.target.value)} : lm))} className="flex-1 accent-orange-500" />
                        <span className="w-8 text-right">{(l.progress * 100).toFixed(0)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Column */}
        <div className="xl:col-span-4 space-y-10">
          <div className="bg-[#0f172a] rounded-[3.5rem] p-10 shadow-2xl text-white relative overflow-hidden">
            <h2 className="text-2xl font-black mb-10 flex items-center gap-4"><Trophy className="text-yellow-400" />實時排行榜</h2>
            <div className="space-y-10 relative z-10">
              {[...teams].sort((a,b) => b.totalKm - a.totalKm).map((t, idx) => (
                <div key={t.id} className="space-y-4">
                  <div className="flex justify-between items-end">
                    <div className="space-y-1">
                      <span className="text-[9px] font-black text-blue-400 uppercase tracking-widest">TOP {idx+1}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-xl font-black">{t.name}</span>
                        <button onClick={() => { setEditingTeamId(t.id); setEditKmValue(t.totalKm.toString()); }} className="text-slate-600 hover:text-white"><Edit2 size={14}/></button>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-mono font-black text-blue-400">{t.totalKm.toFixed(1)}<span className="text-[10px] ml-1 opacity-50">KM</span></div>
                    </div>
                  </div>
                  <div className="h-2 bg-white/5 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${Math.min((t.totalKm/GOAL_KM)*100, 100)}%`, backgroundColor: t.color }} />
                  </div>
                  {editingTeamId === t.id && (
                    <div className="flex gap-2 animate-in slide-in-from-top-2 pt-2">
                      <input type="number" step="0.1" value={editKmValue} onChange={(e) => setEditKmValue(e.target.value)} className="bg-white/10 rounded-xl px-4 py-2 flex-1 font-mono text-white text-xs outline-none" />
                      <button onClick={() => handleUpdateKm('edit')} className="bg-emerald-500 p-2 rounded-xl"><Check size={16}/></button>
                      <button onClick={() => setEditingTeamId(null)} className="bg-red-500/20 text-red-500 p-2 rounded-xl"><X size={16}/></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-[3.5rem] p-10 shadow-xl border border-slate-100 space-y-10">
            <section className="space-y-6">
              <h2 className="text-xl font-black flex items-center gap-4 text-[#005c97]"><Users size={20} /> 團隊管理</h2>
              <div className="flex gap-2">
                <input type="text" placeholder="部門名稱..." value={newTeamName} onChange={(e) => setNewTeamName(e.target.value)} className="flex-1 bg-slate-50 border-0 rounded-2xl px-5 py-4 font-bold outline-none text-sm" />
                <button onClick={addNewTeam} className="bg-[#005c97] text-white p-4 rounded-2xl hover:bg-slate-900 transition-all"><Plus size={20} /></button>
              </div>
            </section>

            <section className="space-y-6 pt-6 border-t border-slate-100">
              <h2 className="text-xl font-black flex items-center gap-4 text-[#005c97]"><Database size={20} /> 賽事備份區</h2>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={exportData} className="flex flex-col items-center gap-2 p-5 rounded-3xl bg-blue-50 text-[#005c97] group">
                  <Download size={20} />
                  <span className="text-[10px] font-black uppercase">匯出備份</span>
                </button>
                <label className="flex flex-col items-center gap-2 p-5 rounded-3xl bg-slate-50 text-slate-600 cursor-pointer">
                  <FileUp size={20} />
                  <span className="text-[10px] font-black uppercase">匯入還原</span>
                  <input type="file" accept=".json" className="hidden" onChange={importData} />
                </label>
              </div>
            </section>
            
            <button onClick={() => { if(confirm("確定要重置所有賽事數據嗎？")) { localStorage.clear(); window.location.reload(); } }} className="w-full py-4 text-[9px] font-black uppercase text-slate-300 hover:text-red-400">
              <Trash2 size={12} className="inline mr-2" /> 清除緩存
            </button>
          </div>
        </div>
      </main>

      {/* Share Modal */}
      {showShareModal && (
        <div className="fixed inset-0 z-[1000] bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-6 animate-in fade-in">
          <div className="bg-white rounded-[3.5rem] p-12 max-w-xl w-full shadow-2xl space-y-8">
            <div className="flex justify-between items-center">
              <h3 className="text-2xl font-black text-[#005c97]">同步賽況給隊友</h3>
              <button onClick={() => setShowShareModal(false)} className="p-3 bg-slate-100 rounded-full hover:bg-red-50 hover:text-red-500 transition-all"><X size={20}/></button>
            </div>
            <p className="text-slate-500 text-sm font-bold leading-relaxed">發送下方網址給隊友，他們開啟後將能同步目前所有隊伍的公里數與地圖設定。</p>
            <div className="relative">
              <input readOnly value={shareUrl} className="w-full bg-slate-50 border-0 rounded-2xl px-6 py-6 font-mono text-xs text-slate-400 outline-none pr-16" />
              <button onClick={() => { navigator.clipboard.writeText(shareUrl); alert("連結已複製！"); }} className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-[#005c97] text-white rounded-xl hover:bg-slate-900 transition-all"><Copy size={16}/></button>
            </div>
            <button onClick={() => setShowShareModal(false)} className="w-full bg-[#005c97] text-white py-5 rounded-2xl font-black uppercase tracking-widest shadow-xl">完成</button>
          </div>
        </div>
      )}

      <footer className="mt-20 py-10 text-center opacity-30">
        <p className="text-[10px] font-black uppercase tracking-[0.5em] text-[#005c97]">Herun Walking Challenge v19.3</p>
      </footer>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.1); border-radius: 10px; }
        input[type="range"] { -webkit-appearance: none; height: 3px; border-radius: 5px; background: #e2e8f0; cursor: pointer; }
        input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #f97316; border: 2px solid white; box-shadow: 0 1px 3px rgba(0,0,0,0.2); }
      `}</style>
    </div>
  );
};

const container = document.getElementById('root');
if (container) {
  const root = createRoot(container);
  root.render(<App />);
}
