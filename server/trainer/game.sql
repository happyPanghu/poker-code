USE poker_trainer;
CREATE TABLE IF NOT EXISTS trainer_players (
  trainer_uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  revision BIGINT UNSIGNED NOT NULL,
  playing BOOLEAN NOT NULL,
  payload JSON NOT NULL,
  INDEX (playing),
  FOREIGN KEY (trainer_uid) REFERENCES trainer_identities(trainer_uid)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS trainer_weekly (
  week_start BIGINT NOT NULL,
  trainer_uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  visible BOOLEAN NOT NULL,
  nickname VARCHAR(24) NOT NULL,
  province VARCHAR(12) NOT NULL,
  hands INT NOT NULL,
  net INT NOT NULL,
  reached BIGINT NOT NULL,
  consent_at BIGINT NOT NULL,
  PRIMARY KEY(week_start,trainer_uid),
  INDEX(week_start,visible,net,hands,reached),
  FOREIGN KEY (trainer_uid) REFERENCES trainer_identities(trainer_uid)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS trainer_results (
  trainer_uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  hand_id BIGINT NOT NULL,
  room_code VARCHAR(24) NOT NULL,
  tier TINYINT NOT NULL,
  rank_week BIGINT,
  net INT NOT NULL,
  settled_at BIGINT NOT NULL,
  PRIMARY KEY (trainer_uid,hand_id),
  FOREIGN KEY (trainer_uid) REFERENCES trainer_identities(trainer_uid)
) ENGINE=InnoDB;
