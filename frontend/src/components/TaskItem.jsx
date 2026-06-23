export function TaskItem({ task, onToggle, onDelete }) {
  return (
    <li
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '10px 12px',
        background: '#fff',
        borderRadius: '4px',
        marginBottom: '6px',
        boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
      }}
    >
      <input
        type="checkbox"
        checked={task.completed}
        onChange={() => onToggle(task)}
        style={{ cursor: 'pointer', width: '16px', height: '16px' }}
      />
      <span
        style={{
          flex: 1,
          textDecoration: task.completed ? 'line-through' : 'none',
          color: task.completed ? '#999' : '#333',
          fontSize: '14px',
        }}
      >
        {task.title}
      </span>
      <button
        onClick={() => onDelete(task.id)}
        style={{
          padding: '4px 10px',
          background: '#ef4444',
          color: '#fff',
          border: 'none',
          borderRadius: '4px',
          cursor: 'pointer',
          fontSize: '12px',
        }}
      >
        Delete
      </button>
    </li>
  );
}
