import { createContext, useContext, useState, useCallback } from 'react';
const Context = createContext(null);
export const useApp = () => useContext(Context);
export function AppProvider({
  user,
  setUser,
  children
}) {
  const [toast, setToast] = useState(null);
  const notify = useCallback(text => {
    setToast(text);
    setTimeout(() => setToast(null), 4500);
  }, []);
  const admin = user.role === 'Super Admin',
    monitor = user.role === 'Administration',
    hr = ['Super Admin', 'HR Manager'].includes(user.role);
  const canRead = k => k === 'social-accounts' && ['Media Person', 'Social Media Handler'].includes(user.role) || admin || user.access?.read?.includes(k === 'video-logs' ? 'video-projects' : k);
  const canWrite = k => !monitor && (k === 'social-accounts' && ['Media Person', 'Social Media Handler'].includes(user.role) || admin || user.access?.write?.includes(k === 'video-logs' ? 'video-projects' : k));
  const canManage = k => admin || !(['Social Media Handler', 'Media Person'].includes(user.role) && ['facebook-pages', 'social-accounts', 'social-metrics', 'social-posts'].includes(k)) && user.access?.manage?.includes(k === 'video-logs' ? 'video-projects' : k);
  return <Context.Provider value={{
    user,
    setUser,
    notify,
    admin,
    hr,
    monitor,
    canRead,
    canWrite,
    canManage
  }}>{children}{toast && <div className="app-toast" role="status"><IconCheck /> {toast}<button onClick={() => setToast(null)} aria-label="Dismiss notification">×</button></div>}</Context.Provider>;
}
const IconCheck = () => <i className="fa-solid fa-circle-check" aria-hidden="true" />;
