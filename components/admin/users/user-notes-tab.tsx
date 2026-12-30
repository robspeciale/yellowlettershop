'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Send } from 'lucide-react';

interface Note {
  id: string;
  content: string;
  created_at: string;
}

interface UserNotesTabProps {
  notes: Note[];
  disabled: boolean;
  onAddNote: (content: string) => void;
}

export function UserNotesTab({ notes, disabled, onAddNote }: UserNotesTabProps) {
  const [newNote, setNewNote] = useState('');
  const handleSubmit = () => {
    if (!disabled && newNote.trim()) onAddNote(newNote.trim());
  };

  return (
    <div className="space-y-4">
      {/* Add Note Form */}
      <div className="flex gap-2">
        <Textarea
          aria-label="Internal note"
          disabled={disabled}
          maxLength={5000}
          value={newNote}
          onChange={(e) => setNewNote(e.target.value)}
          placeholder="Add an internal note about this user..."
          rows={2}
          className="min-w-0 flex-1"
        />
        <Button
          onClick={handleSubmit}
          aria-label="Add note"
          disabled={disabled || !newNote.trim()}
          size="icon"
          className="self-end"
        >
          <Send className="h-4 w-4" />
        </Button>
      </div>

      {/* Notes List */}
      <p className="text-sm text-muted-foreground">Up to 50 recent notes.</p>
      {notes.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-4">No notes yet.</p>
      ) : (
        <div className="space-y-2">
          {notes.map((note) => (
            <Card key={note.id}>
              <CardContent className="p-3">
                <p className="break-words text-sm whitespace-pre-wrap">{note.content}</p>
                <p className="text-xs text-muted-foreground mt-2">
                  {new Date(note.created_at).toLocaleString()}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
