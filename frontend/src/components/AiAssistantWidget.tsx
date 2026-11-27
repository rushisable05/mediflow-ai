import { useState } from 'react';
import { Bot, Send } from 'lucide-react';
import { apiRequest } from '../api/client';

interface Slot {
  startTime: string;
  endTime: string;
}

interface AiChatResponse {
  reply: string;
  suggestedDate?: string;
  suggestedSlots?: Slot[];
}

export function AiAssistantWidget({
  onSelectSlot,
}: {
  onSelectSlot?: (date: string, startTime: string) => void;
}) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<AiChatResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AiChatResponse>('/api/ai/public/chat', {
        method: 'POST',
        body: JSON.stringify({ message: input.trim() }),
      });
      setResponse(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
      <div className="flex items-center gap-2 text-teal-700 font-semibold text-sm mb-3">
        <Bot className="w-4 h-4" />
        <span>AI Appointment Assistant</span>
      </div>
      <p className="text-xs text-slate-500 mb-3">
        Ask about available slots (e.g., &ldquo;Any slots tomorrow?&rdquo;) or booking rules. You
        must select and confirm your slot personally.
      </p>

      <form onSubmit={handleAsk} className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about slots or clinic hours..."
          className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-3 py-2 rounded-lg bg-teal-600 text-white text-sm font-medium hover:bg-teal-700 disabled:opacity-50 flex items-center gap-1"
        >
          <Send className="w-3.5 h-3.5" />
          {loading ? '...' : 'Ask'}
        </button>
      </form>

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

      {response && (
        <div className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700">
          <p>{response.reply}</p>
          {response.suggestedSlots && response.suggestedSlots.length > 0 && response.suggestedDate && (
            <div className="mt-3 flex flex-wrap gap-2">
              {response.suggestedSlots.map((slot) => (
                <button
                  key={slot.startTime}
                  type="button"
                  onClick={() => onSelectSlot?.(response.suggestedDate!, slot.startTime)}
                  className="px-2.5 py-1 rounded-md bg-teal-50 text-teal-700 border border-teal-200 text-xs font-medium hover:bg-teal-100"
                >
                  {response.suggestedDate} · {slot.startTime}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
