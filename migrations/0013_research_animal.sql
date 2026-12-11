-- An animal study whose original title doesn't say so slipped past 0012: drop studies whose AI card says they are
-- animal or rodent studies. New ones are rated low by the AI and not stored (scripts/researchLib.ts).

DELETE FROM research
WHERE lower(json_extract(data, '$.card.en.title') || ' ' || json_extract(data, '$.card.en.summary') || ' ' ||
    json_extract(data, '$.card.en.conclusion')) LIKE '%rodent%'
  OR lower(json_extract(data, '$.card.en.title') || ' ' || json_extract(data, '$.card.en.summary') || ' ' ||
    json_extract(data, '$.card.en.conclusion')) LIKE '%animal stud%';
