import React, { useState, useEffect } from 'react';
import { GoogleGenAI, Type } from "@google/genai";
import { motion, AnimatePresence } from "motion/react";
import { 
  Youtube, 
  Sparkles, 
  Play, 
  CheckCircle, 
  AlertCircle, 
  Loader2, 
  LogOut, 
  Settings,
  Plus,
  History
} from 'lucide-react';
import { VideoCampaign, UserProfile } from './types';
import { SpeedInsights } from '@vercel/speed-insights/react';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [campaigns, setCampaigns] = useState<VideoCampaign[]>([]);
  const [authChecking, setAuthChecking] = useState(true);

  useEffect(() => {
    checkAuthStatus();
    
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        checkAuthStatus();
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const checkAuthStatus = async () => {
    try {
      const response = await fetch('/api/auth/status');
      const data = await response.json();
      setIsAuthenticated(data.authenticated);
      setUser(data.user);
    } catch (err) {
      console.error('Auth check error:', err);
    } finally {
      setAuthChecking(false);
    }
  };

  const handleConnect = async () => {
    try {
      const response = await fetch('/api/auth/url');
      const { url } = await response.json();
      window.open(url, 'oauth_popup', 'width=600,height=700');
    } catch (error) {
      console.error('Failed to get auth URL:', error);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout');
    setIsAuthenticated(false);
    setUser(null);
  };

  const generateAndProcess = async () => {
    if (!prompt) return;

    const newId = Date.now().toString();
    const newCampaign: VideoCampaign = {
      id: newId,
      prompt,
      title: '',
      description: '',
      tags: [],
      status: 'generating_script',
      createdAt: new Date().toISOString(),
    };

    setCampaigns(prev => [newCampaign, ...prev]);
    setPrompt('');

    try {
      // 1. Generate Metadata using Gemini
      const metadataResponse = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Generate YouTube video metadata for a video about: ${prompt}. Return JSON with "title", "description", and "tags" (array of strings).`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              tags: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ["title", "description", "tags"]
          }
        }
      });

      const metadata = JSON.parse(metadataResponse.text || '{}');
      updateCampaign(newId, { 
        ...metadata, 
        status: 'generating_video' 
      });

      // 2. Generate Video using Veo
      const videoOperation = await ai.models.generateVideos({
        model: 'veo-3.1-lite-generate-preview',
        prompt: `A dynamic, engaging YouTube video for: ${prompt}. Visuals should be high quality and topic-relevant.`,
        config: {
          numberOfVideos: 1,
          resolution: '720p',
          aspectRatio: '16:9'
        }
      });

      let operation: any = videoOperation;
      while (!operation.done) {
        await new Promise(r => setTimeout(r, 5000));
        operation = await (ai.operations as any).get(operation.name);
      }

      if (operation.error) throw new Error(operation.error.message);
      
      const videoResult = operation.response as any;
      const videoUrl = videoResult.videos?.[0]?.downloadUri || videoResult.videos?.[0]?.uri;

      if (!videoUrl) throw new Error("Video URL not found in generation response");

      updateCampaign(newId, { 
        videoUrl,
        status: 'uploading' 
      });

      // 3. Upload to YouTube via Backend
      const videoBlobResponse = await fetch(videoUrl);
      const videoBlob = await videoBlobResponse.blob();
      const reader = new FileReader();
      
      const base64Video = await new Promise<string>((resolve) => {
        reader.onloadend = () => resolve(reader.result as string);
        reader.readAsDataURL(videoBlob);
      });

      const uploadResponse = await fetch('/api/youtube/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: metadata.title,
          description: metadata.description,
          tags: metadata.tags,
          videoData: base64Video
        })
      });

      const uploadResult = await uploadResponse.json();
      if (!uploadResponse.ok) throw new Error(uploadResult.error || 'Upload failed');

      updateCampaign(newId, { 
        videoId: uploadResult.videoId,
        status: 'completed' 
      });

    } catch (error: any) {
      console.error('Process error:', error);
      updateCampaign(newId, { status: 'failed' });
    }
  };

  const updateCampaign = (id: string, updates: Partial<VideoCampaign>) => {
    setCampaigns(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <Loader2 className="w-8 h-8 text-white animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-bg-black text-text-main font-sans overflow-hidden">
      {/* Sidebar */}
      <aside className="w-[240px] bg-surface-dark border-r border-border p-8 flex flex-col gap-12 shrink-0">
        <div className="serif text-[22px] italic text-accent tracking-tight">
          AutoTube.ai
        </div>
        <nav>
          <ul className="flex flex-col gap-6 text-[13px] uppercase tracking-wider text-text-muted">
            <li className="text-text-main font-bold cursor-pointer hover:text-accent transition-colors">Studio Dashboard</li>
            <li className="cursor-pointer hover:text-accent transition-colors">Automation Logs</li>
            <li className="cursor-pointer hover:text-accent transition-colors">Prompt Templates</li>
            <li className="cursor-pointer hover:text-accent transition-colors">Channel Health</li>
            <li className="cursor-pointer hover:text-accent transition-colors">Asset Library</li>
            <li className="cursor-pointer hover:text-accent transition-colors">Settings</li>
          </ul>
        </nav>

        <div className="mt-auto pt-8 border-t border-border">
          {isAuthenticated ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <img src={user?.picture} alt={user?.name} className="w-8 h-8 rounded-full border border-accent/20" />
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-text-main leading-none">{user?.name}</span>
                  <span className="text-[10px] text-text-muted mt-1 uppercase tracking-tighter">Premium Access</span>
                </div>
              </div>
              <button 
                onClick={handleLogout}
                className="text-[10px] text-left uppercase tracking-widest text-text-muted hover:text-red-500 transition-colors flex items-center gap-2"
              >
                <LogOut className="w-3 h-3" />
                Disconnect
              </button>
            </div>
          ) : (
            <button 
              onClick={handleConnect}
              className="w-full btn-accent !py-3 !text-[10px] flex items-center justify-center gap-2"
            >
              <Youtube className="w-4 h-4" />
              Connect
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 grid grid-rows-[80px_1fr_180px] px-10 overflow-hidden">
        <header className="flex items-center justify-between border-b border-border">
          <h1 className="serif text-2xl font-normal text-text-main">Orchestration Panel</h1>
          <div className="text-[10px] uppercase tracking-[1.5px] text-text-muted">
            System Status: <span className="text-accent">Active</span>
          </div>
        </header>

        <div className="grid grid-cols-[1.5fr_1fr] gap-10 pt-10 overflow-hidden">
          {/* Workspace Left */}
          <div className="space-y-6 overflow-y-auto pr-4">
            <div className="card-luxury p-6 space-y-6">
              <div>
                <span className="label-micro block mb-3">Core Vision Prompt</span>
                <textarea 
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Describe your cinematic vision..."
                  className="input-luxury h-[120px] resize-none"
                />
              </div>
              
              <div>
                <span className="label-micro block mb-2">Style Profile</span>
                <div className="text-[13px] text-text-muted">
                  Cinematic Dark &bull; 4K Ultra HD &bull; AI Voice: 'Seraphina'
                </div>
              </div>

              <button 
                disabled={!isAuthenticated || !prompt}
                onClick={generateAndProcess}
                className="w-full btn-accent flex items-center justify-center gap-2 disabled:opacity-30"
              >
                <Sparkles className="w-4 h-4" />
                Initialize Generation Cycle
              </button>
            </div>
          </div>

          {/* Workspace Right - History */}
          <div className="space-y-6 overflow-hidden flex flex-col">
            <span className="label-micro">Active Operations</span>
            <div className="flex-1 overflow-y-auto space-y-5 pr-2">
              <AnimatePresence>
                {campaigns.length === 0 ? (
                  <div className="serif italic text-text-muted text-sm py-10 opacity-50">
                    Queue empty &bull; Waiting for input
                  </div>
                ) : (
                  campaigns.map(campaign => (
                    <motion.div 
                      key={campaign.id}
                      layout
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="border-l-2 border-accent pl-4 py-1"
                    >
                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between items-start">
                          <h3 className="text-sm font-bold tracking-tight line-clamp-1">{campaign.title || campaign.prompt}</h3>
                          <StatusBadge status={campaign.status} />
                        </div>
                        <div className="text-[11px] text-text-muted flex items-center gap-2">
                          {campaign.status === 'completed' ? 'Operation finalized' : 'Processing cycle...'}
                          &bull; {new Date(campaign.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        {campaign.videoId && (
                          <a 
                            href={`https://youtube.com/watch?v=${campaign.videoId}`} 
                            target="_blank" 
                            rel="noreferrer"
                            className="text-[10px] text-accent uppercase tracking-widest mt-2 hover:underline inline-flex items-center gap-1"
                          >
                            Access Asset <Youtube className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </motion.div>
                  ))
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Footer / Status Bar */}
        <footer className="border-t border-border flex items-center justify-between py-10">
          <div className="flex gap-16">
            <div className="text-center">
              <div className="serif text-[28px] text-accent leading-none">{campaigns.filter(c => c.status === 'completed').length}</div>
              <div className="text-[10px] uppercase tracking-wider text-text-muted mt-2">Cycle Uploads</div>
            </div>
            <div className="text-center">
              <div className="serif text-[28px] text-accent leading-none">98.2%</div>
              <div className="text-[10px] uppercase tracking-wider text-text-muted mt-2">Efficiency</div>
            </div>
          </div>

          <div className="w-[300px] flex flex-col gap-2">
            <div className="flex justify-between text-[11px]">
              <span className="text-text-muted uppercase tracking-widest">Buffer Sync</span>
              <span className="text-accent">Optimized</span>
            </div>
            <div className="h-[2px] bg-border w-full relative">
              <div className="absolute top-0 left-0 h-full bg-accent w-[65%]" />
            </div>
          </div>

          <div className="text-center">
            <div className="serif text-[28px] text-accent leading-none">v3.1</div>
            <div className="text-[10px] uppercase tracking-wider text-text-muted mt-2">Core Kernel</div>
          </div>
        </footer>
      </main>
      <SpeedInsights />
    </div>
  );
}

function StatusBadge({ status }: { status: VideoCampaign['status'] }) {
  if (status === 'completed') return <span className="text-[8px] bg-accent/10 text-accent font-bold uppercase tracking-widest px-1.5 py-0.5 border border-accent/20">Finalized</span>;
  if (status === 'failed') return <span className="text-[8px] bg-red-500/10 text-red-400 font-bold uppercase tracking-widest px-1.5 py-0.5 border border-red-500/20">Halted</span>;
  return <Loader2 className="w-3 h-3 text-accent animate-spin" />;
}
