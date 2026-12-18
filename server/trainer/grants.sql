-- Pre-create trainer_auth with a dedicated secret on the isolated instance.
-- Use the host binding of that account in all statements.
GRANT SELECT, INSERT, UPDATE (trainer_uid)
  ON poker_trainer.trainer_identities TO 'trainer_auth'@'%';
GRANT SELECT, INSERT, DELETE
  ON poker_trainer.trainer_sessions TO 'trainer_auth'@'%';
GRANT SELECT, INSERT, UPDATE ON poker_trainer.trainer_players TO 'trainer_auth'@'%';
GRANT SELECT, INSERT, UPDATE ON poker_trainer.trainer_weekly TO 'trainer_auth'@'%';
GRANT INSERT ON poker_trainer.trainer_results TO 'trainer_auth'@'%';
