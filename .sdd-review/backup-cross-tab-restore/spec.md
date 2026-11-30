# Cross-tab restore compensation
Capture food rollback state inside its existing writer lock. An undo may restore that snapshot only if the stored replacement is still owned by this restore; otherwise preserve newer edits and report the conflict.
