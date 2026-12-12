-- k2112: точная база блюд - сложность (1..10, без UI) и признак походного блюда.
ALTER TABLE recipes ADD COLUMN complexity SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE recipes ADD CONSTRAINT recipes_complexity_check CHECK (complexity BETWEEN 1 AND 10);
ALTER TABLE recipes ADD COLUMN is_trip BOOLEAN NOT NULL DEFAULT false;
