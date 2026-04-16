export interface VideoCampaign {
  id: string;
  prompt: string;
  title: string;
  description: string;
  tags: string[];
  status: 'idle' | 'generating_script' | 'generating_video' | 'uploading' | 'completed' | 'failed';
  videoId?: string;
  videoUrl?: string; // Local preview
  createdAt: string;
}

export interface UserProfile {
  name: string;
  picture: string;
  email: string;
}
