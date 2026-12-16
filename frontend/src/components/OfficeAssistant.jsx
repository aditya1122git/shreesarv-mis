import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../context.jsx';
import { Icon } from './UI.jsx';
export default function OfficeAssistant() {
  const {
      monitor
    } = useApp(),
    [open, setOpen] = useState(false),
    [input, setInput] = useState(''),
    [busy, setBusy] = useState(false),
    [messages, setMessages] = useState([]);
  async function ask(message) {
    if (!message.trim() || busy) return;
    setInput('');
    setBusy(true);
    setMessages(previous => [...previous, {
      role: 'user',
      text: message
    }]);
    try {
      const data = await api('/assistant', {
        method: 'POST',
        body: {
          message
        }
      });
      setMessages(previous => [...previous, {
        role: 'assistant',
        text: data.answer,
        links: data.links
      }]);
    } catch (error) {
      setMessages(previous => [...previous, {
        role: 'assistant',
        text: error.message
      }]);
    } finally {
      setBusy(false);
    }
  }
  return <div className="office-assistant">{open && <section className="office-assistant-panel" aria-label="Office assistant"><header><div><strong>Shreesarv office assistant</strong><small>Live office summaries within your permissions</small></div><button className="icon-btn" aria-label="Close office assistant" onClick={() => setOpen(false)}><Icon name="xmark" /></button></header><div className="assistant-prompts">{['Summarize tasks', 'Projects overview', 'Performance insights', ...(!monitor ? ['Attendance today'] : [])].map(message => <button className="btn btn-white btn-sm" disabled={busy} key={message} onClick={() => ask(message)}>{message}</button>)}</div><div className="assistant-messages" aria-live="polite">{!messages.length && <p>Choose a summary or ask about your tasks, projects, social work or attendance.</p>}{messages.map((message, index) => <div className={'assistant-message ' + message.role} key={index}><small>{message.role === 'user' ? 'You' : 'Office assistant'}</small><p>{message.text}</p>{message.links?.map(link => <Link key={link.url} to={link.url} onClick={() => setOpen(false)}>{link.label} <Icon name="arrow-right" /></Link>)}</div>)}{busy && <p>Checking your workspace...</p>}</div><form onSubmit={event => {
        event.preventDefault();
        ask(input);
      }}><input className="form-control" aria-label="Ask about office work" placeholder="Ask about tasks or projects..." maxLength={1000} minLength={2} required value={input} onChange={event => setInput(event.target.value)} /><button className="btn btn-primary" disabled={busy} aria-label="Send office question"><Icon name="paper-plane" /></button></form></section>}<button className="btn btn-primary assistant-toggle" aria-expanded={open} aria-label="Open office assistant" onClick={() => setOpen(!open)}><Icon name="comments" /> Office help</button></div>;
}
