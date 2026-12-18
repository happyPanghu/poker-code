-- Run once as the administrator of the separate trainer instance.
CREATE DATABASE poker_trainer CHARACTER SET utf8mb4;
USE poker_trainer;

CREATE TABLE trainer_identities (
   appid VARBINARY(64) NOT NULL, openid VARBINARY(128) NOT NULL,
   trainer_uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
   created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
   PRIMARY KEY (appid,openid), UNIQUE KEY (trainer_uid)
 ) ENGINE=InnoDB;

CREATE TABLE trainer_sessions (
   digest BINARY(32) PRIMARY KEY,
   trainer_uid CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
   expires_at BIGINT NOT NULL, INDEX (expires_at),
   FOREIGN KEY (trainer_uid) REFERENCES trainer_identities(trainer_uid)
 ) ENGINE=InnoDB;
