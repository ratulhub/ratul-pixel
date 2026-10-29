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
