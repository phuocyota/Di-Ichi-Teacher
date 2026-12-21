import { Eraser, Highlighter, PenLine, Trash2, Undo2 } from 'lucide-react'

const colors = ['#ef4444', '#facc15', '#22c55e', '#2563eb', '#171717', '#ffffff']

export function DrawingToolbar({ enabled, toggle, tool, setTool, color, setColor, width, setWidth, isHost, undo, clear }) {
  return (
    <div className="live-annotation-tools" role="toolbar" aria-label="Công cụ chú thích">
      <button type="button" aria-pressed={enabled} onClick={toggle}>Chú thích</button>
      {enabled && <>
        <button type="button" aria-pressed={tool === 'pen'} onClick={() => setTool('pen')}><PenLine /> Bút (P)</button>
        <button type="button" aria-pressed={tool === 'highlighter'} onClick={() => setTool('highlighter')}><Highlighter /> Dạ quang (H)</button>
        <div className="live-annotation-colors">
          {colors.map(value => (
            <button type="button" key={value} style={{ backgroundColor: value }} aria-label={`Màu ${value}`}
              aria-pressed={color === value} onClick={() => setColor(value)} />
          ))}
        </div>
        <select aria-label="Độ dày" value={width} onChange={event => setWidth(Number(event.target.value))}>
          <option value={16}>Mảnh</option>
          <option value={32}>Vừa</option>
          <option value={56}>Đậm</option>
        </select>
        {isHost && <>
          <button type="button" aria-pressed={tool === 'eraser'} onClick={() => setTool('eraser')}><Eraser /> Tẩy nét</button>
          <button type="button" onClick={undo}><Undo2 /> Hoàn tác</button>
          <button type="button" onClick={clear}><Trash2 /> Xoá trang (C)</button>
        </>}
      </>}
    </div>
  )
}
