import type { Ref } from 'react';

interface FileInputProps {
  /** Open the browser's file chooser with `ref.current.click()`. */
  ref: Ref<HTMLInputElement>;
  accept: string;
  multiple?: boolean;
  /** Always at least one. */
  onFiles: (files: File[]) => void;
}

export function FileInput({ ref, accept, multiple, onFiles }: FileInputProps) {
  return (
    <input
      ref={ref}
      type="file"
      accept={accept}
      multiple={multiple}
      hidden
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        // Lets the same file be chosen again.
        e.target.value = '';
        if (files.length) onFiles(files);
      }}
    />
  );
}
