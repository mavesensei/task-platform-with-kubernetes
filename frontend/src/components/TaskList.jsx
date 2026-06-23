import { TaskItem } from './TaskItem';

export function TaskList({ tasks, onToggle, onDelete }) {
  if (tasks.length === 0) {
    return <p style={{ color: '#999', fontSize: '14px' }}>No tasks yet. Add one above!</p>;
  }
  return (
    <ul style={{ listStyle: 'none' }}>
      {tasks.map((task) => (
        <TaskItem key={task.id} task={task} onToggle={onToggle} onDelete={onDelete} />
      ))}
    </ul>
  );
}
