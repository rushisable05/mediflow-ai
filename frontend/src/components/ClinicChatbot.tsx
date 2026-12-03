import { useState } from 'react';
import { Bot, Send, MessageCircle, X } from 'lucide-react';
import { apiRequest } from '../api/client';

interface Slot {
  startTime: string;
  endTime: string;
}

interface ChatMessage {
  id: string;
  sender: 'USER' | 'BOT';
  text: string;
  suggestedDate?: string;
  suggestedSlots?: Slot[];
}

interface AiChatResponse {
  reply: string;
  suggestedDate?: string;
  suggestedSlots?: Slot[];
}

const QUICK_PROMPTS = [
  'Any slots tomorrow?',
  'Clinic timings & fee?',
  'How do I book?',
  'Video consultation?',
];

export function ClinicChatbot({
  floating = false,
  onSelectSlot,
}: {
  floating?: boolean;
  onSelectSlot?: (date: string, startTime: string) => void;
}) {
  const [open, setOpen] = useState(!floating);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'BOT',
      text: 'Hi! I am the MediFlow Assistant. Ask me about available appointment slots, clinic timings, or video consultations — or tap a quick question below.',
    },
  ]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'USER',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await apiRequest<AiChatResponse>('/api/ai/public/chat', {
        method: 'POST',
        body: JSON.stringify({ message: trimmed }),
      });

      const botMsg: ChatMessage = {
        id: `b-${Date.now()}`,
        sender: 'BOT',
        text: res.reply,
        suggestedDate: res.suggestedDate,
        suggestedSlots: res.suggestedSlots,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: 'BOT',
          text: (err as Error).message || 'Could not reach the assistant right now.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  if (floating && !open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-teal-600 text-white shadow-lg hover:bg-teal-700 text-sm font-medium"
      >
        <MessageCircle className="w-4 h-4" />
        <span>Clinic Assistant</span>
      </button>
    );
  }

  return (
    <div
      className={
        floating
          ? 'fixed bottom-5 right-5 z-50 w-[340px] sm:w-[370px] bg-white border border-slate-200 rounded-2xl shadow-xl flex flex-col overflow-hidden'
          : 'bg-white border border-slate-200 rounded-2xl shadow-sm flex flex-col overflow-hidden'
      }
    >
      <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Bot className="w-4 h-4 text-teal-400" />
          <span>MediFlow AI Chatbot</span>
        </div>
        {floating && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close chatbot"
            className="text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Chat History */}
      <div className="p-3.5 space-y-3 max-h-72 overflow-y-auto bg-slate-50/70">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.sender === 'USER' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                m.sender === 'USER'
                  ? 'bg-teal-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              <p>{m.text}</p>
              {m.suggestedSlots && m.suggestedSlots.length > 0 && m.suggestedDate && (
                <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {m.suggestedSlots.map((slot) => (
                    <button
                      key={slot.startTime}
                      type="button"
                      onClick={() => onSelectSlot?.(m.suggestedDate!, slot.startTime)}
                      className="px-2 py-1 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[11px] font-medium hover:bg-teal-100"
                    >
                      {m.suggestedDate} · {slot.startTime}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && <p className="text-xs text-slate-400">Checking live availability...</p>}
      </div>

      {/* Quick Prompts */}
      <div className="px-3 py-2 border-t border-slate-100 bg-white flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendMessage(q)}
            className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-teal-50 text-slate-700 hover:text-teal-700 text-[11px] font-medium"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="p-3 border-t border-slate-200 bg-white flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type your question..."
          className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-3 py-2 rounded-lg bg-teal-600 text-white text-xs font-medium hover:bg-teal-700 disabled:opacity-40 flex items-center gap-1"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
