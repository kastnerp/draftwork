import type { Ref } from 'react';

interface FileInputProps {
  /** Open the browser's file chooser with `ref.current.click()`. */
  ref: Ref<HTMLInputElement>;
  accept: string;
  onFile: (file: File) => void;
}

export function FileInput({ ref, accept, onFile }: FileInputProps) {
  return (
    <input
      ref={ref}
      type="file"
      accept={accept}
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0];
        // Lets the same file be chosen again.
        e.target.value = '';
        if (file) onFile(file);
      }}
    />
  );
}
