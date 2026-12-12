-- Default configurable cashew grade definitions
-- Administrators can add, edit, reorder, or deactivate grades in NeuraControl UI.

INSERT INTO public.grade_definitions (code, name, category, color, sort_order, is_active, description)
VALUES
  ('W180', 'White Whole 180 (King)', 'good', '#1d4ed8', 1, TRUE, 'Premium extra-large white whole kernels (~180/lb)'),
  ('W210', 'White Whole 210 (Jumbo)', 'good', '#2563eb', 2, TRUE, 'Large white whole kernels (~210/lb)'),
  ('W240', 'White Whole 240', 'good', '#3b82f6', 3, TRUE, 'Standard large white whole kernels (~240/lb)'),
  ('W320', 'White Whole 320', 'good', '#0ea5e9', 4, TRUE, 'Most common commercial white whole grade (~320/lb)'),
  ('W450', 'White Whole 450', 'good', '#06b6d4', 5, TRUE, 'Smaller white whole kernels (~450/lb)'),
  ('SW240', 'Scorched Whole 240', 'good', '#14b8a6', 6, TRUE, 'Lightly scorched whole kernels (~240/lb)'),
  ('SPLITS', 'White Splits (S)', 'good', '#10b981', 7, TRUE, 'Cleanly split half kernels'),
  ('LWP', 'Large White Pieces', 'good', '#6366f1', 8, TRUE, 'Broken pieces larger than 4.75 mm'),
  ('SWP', 'Small White Pieces', 'good', '#8b5cf6', 9, TRUE, 'Broken pieces 2.36–4.75 mm'),
  ('BB', 'Baby Bits', 'good', '#64748b', 10, TRUE, 'Small uniform kernel fragments')
ON CONFLICT (code) DO NOTHING;
