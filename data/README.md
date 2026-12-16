# Data

## norm-experiment.csv

Data from an online experiment on the effect of collective norms on visual
self-disclosure on social media (Masur, DiFranzo & Bazarova, 2021). It is a
3 × 3 between-subjects design with 677 participants. Participants saw a
social media feed of about 50 posts. The feeds differed in the share of posts
in which the user showed his or her face (`norm`: 0%, 20%, 80%) and in the
share of profile pictures that showed a face (`profile`: 0%, 20%, 80%).

| Variable | Content |
|---|---|
| `id` | Running number (the original response identifiers were removed) |
| `condition`, `norm`, `profile` | Experimental condition and its two factors |
| `ESL_NOR_01` to `ESL_NOR_12` | Norm perceptions, 7-point scale |
| `ESL_BEH_01` to `ESL_BEH_06` | Intention to disclose oneself visually, 7-point scale |
| `CRI_THI_01` to `CRI_THI_09` | Disposition for critical thinking, 7-point scale |
| `age`, `gender`, `edu` | Socio-demographics |

This file is a subset of the full data set, which is available at
<https://osf.io/kfm6x>. It is shared under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). If you use it,
please cite the article:

Masur, P. K., DiFranzo, D., & Bazarova, N. N. (2021). Behavioral contagion on
social media: Effects of social norms, design interventions, and critical media
literacy on self-disclosure. *PLOS ONE, 16*(7), e0254670.
<https://doi.org/10.1371/journal.pone.0254670>

## Data that is not in this folder

The multilevel exercise uses `MathAchieve` from the R package `nlme`, which is
installed with R. It is a sample of 7,185 students in 160 schools from the
1982 High School and Beyond survey (Bryk & Raudenbush, 1992).

The last task of the multilevel exercise loads the data of an experience
sampling study directly from the Open Science Framework
(<https://osf.io/czfv5>).
