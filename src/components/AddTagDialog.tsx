'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface AddTagDialogProps {
  open: boolean;
  defaultGroup: string;
  onClose: () => void;
  onAdd: (group: string, tagName: string, value: string) => void;
}

const COMMON_TAGS = [
  { group: 'IFD0', name: 'Artist' },
  { group: 'IFD0', name: 'Copyright' },
  { group: 'IFD0', name: 'ImageDescription' },
  { group: 'IFD0', name: 'Software' },
  { group: 'ExifIFD', name: 'UserComment' },
  { group: 'PNG', name: 'Comment' },
  { group: 'PNG', name: 'Author' },
];

export function AddTagDialog({
  open,
  defaultGroup,
  onClose,
  onAdd,
}: AddTagDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [group, setGroup] = useState(defaultGroup);
  const [tagName, setTagName] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setGroup(defaultGroup);
      setTagName('');
      setValue('');
      setError('');
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open, defaultGroup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = tagName.trim();
    if (!cleanName || !/^[A-Za-z0-9_-]+$/.test(cleanName)) {
      setError('Enter a valid tag name using letters, digits, underscores, or hyphens.');
      return;
    }
    onAdd(group, cleanName, value);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="rp-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="rp-insp-head">
        <h2>Add metadata tag</h2>
        <button
          type="button"
          className="rp-btn rp-btn--sm rp-btn--subtle"
          onClick={onClose}
          aria-label="Close dialog"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form className="rp-form-stack" onSubmit={handleSubmit} noValidate>
        <div className="rp-field">
          <label className="rp-label" htmlFor="rp-add-group">
            Metadata group
          </label>
          <select
            id="rp-add-group"
            className="rp-input"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            <option value="IFD0">IFD0 (EXIF primary)</option>
            <option value="ExifIFD">ExifIFD (EXIF detail)</option>
            <option value="PNG">PNG (text chunk)</option>
            <option value="XMP">XMP (extensible metadata)</option>
          </select>
        </div>

        <div className="rp-field">
          <label className="rp-label" htmlFor="rp-add-name">
            Tag name (required)
          </label>
          <input
            id="rp-add-name"
            name="tagName"
            type="text"
            className="rp-input"
            placeholder="Artist"
            value={tagName}
            aria-required="true"
            aria-invalid={Boolean(error)}
            aria-describedby="rp-add-name-help"
            onChange={(e) => {
              setTagName(e.target.value);
              if (error) setError('');
            }}
          />
          <p
            id="rp-add-name-help"
            className={`rp-helper ${error ? 'rp-helper--error' : ''}`}
          >
            {error || 'Common EXIF or PNG key, such as Artist, Copyright, or Comment.'}
          </p>
        </div>

        <div className="rp-inline-actions">
          {COMMON_TAGS.map((preset) => (
            <button
              key={`${preset.group}:${preset.name}`}
              type="button"
              className="rp-btn rp-btn--sm rp-btn--subtle"
              onClick={() => {
                setGroup(preset.group);
                setTagName(preset.name);
                setError('');
              }}
            >
              {preset.name}
            </button>
          ))}
        </div>

        <div className="rp-field">
          <label className="rp-label" htmlFor="rp-add-val">
            Value
          </label>
          <textarea
            id="rp-add-val"
            name="tagValue"
            className="rp-textarea"
            placeholder="Ratul Studio"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>

        <div className="rp-dialog-actions">
          <button type="button" className="rp-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="rp-btn rp-btn--primary">
            Stage tag
          </button>
        </div>
      </form>
    </dialog>
  );
}
