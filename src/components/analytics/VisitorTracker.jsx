import { useEffect } from 'react';
import { base44 } from '@/api/base44Client';

// Lightweight tracker: writes one row to page_views per navigation.
// Server fills country/city (Vercel headers) and user_id (session token)

export default function VisitorTracker({ pageName }) {
  useEffect(() => {
    const track = async () => {
      try {
        let sessionId = sessionStorage.getItem('artroyal_session_id');
        if (!sessionId) {
          sessionId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
          sessionStorage.setItem('artroyal_session_id', sessionId);
        }

        // Location comes from Vercel edge headers on the server: no third-party call, no IP stored
        await base44.entities.PageView.create({
          page_name: pageName || document.title || 'unknown',
          url: window.location.pathname + window.location.search,
          referrer: document.referrer || null,
          user_agent: navigator.userAgent,
          session_id: sessionId,
        });
      } catch (e) {
        // Silently fail — analytics must never break the UX
      }
    };
    track();
  }, [pageName]);

  return null;
}
