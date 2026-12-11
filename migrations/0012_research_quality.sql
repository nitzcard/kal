-- The research job no longer keeps weak studies (scripts/researchLib.ts). Drop the ones already stored: rated low by
-- the AI, or titled as an animal / lab study, a protocol, a pilot or feasibility trial, or a secondary analysis.

DELETE FROM research
WHERE json_extract(data, '$.card.quality') = 'low'
  OR lower(json_extract(data, '$.title')) LIKE '% rats%'
  OR lower(json_extract(data, '$.title')) LIKE '% mice%'
  OR lower(json_extract(data, '$.title')) LIKE '%murine%'
  OR lower(json_extract(data, '$.title')) LIKE '%rodent%'
  OR lower(json_extract(data, '$.title')) LIKE '%animal model%'
  OR lower(json_extract(data, '$.title')) LIKE '%animal stud%'
  OR lower(json_extract(data, '$.title')) LIKE '%preclinical%'
  OR lower(json_extract(data, '$.title')) LIKE '%in vitro%'
  OR lower(json_extract(data, '$.title')) LIKE '%protocol%'
  OR lower(json_extract(data, '$.title')) LIKE '%pilot%'
  OR lower(json_extract(data, '$.title')) LIKE '%feasibility%'
  OR lower(json_extract(data, '$.title')) LIKE '%secondary analysis%'
  OR lower(json_extract(data, '$.title')) LIKE '%post hoc%'
  OR lower(json_extract(data, '$.title')) LIKE '%post-hoc%';
