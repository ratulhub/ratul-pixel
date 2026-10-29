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
