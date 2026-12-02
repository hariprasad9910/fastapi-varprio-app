"""Built-in reference clinical cohorts covering Germline WES, Germline WGS, Somatic WES, and Somatic WGS."""
from __future__ import annotations

TRIO_PED = """#FamilyID\tIndividualID\tPaternalID\tMaternalID\tSex\tPhenotype
FAM_NEURO_01\tPROBAND_01\tFATHER_01\tMOTHER_01\t1\t2
FAM_NEURO_01\tFATHER_01\t0\t0\t1\t1
FAM_NEURO_01\tMOTHER_01\t0\t0\t2\t1
"""

TRIO_HPO = """HP:0001250\tSeizures
HP:0001263\tGlobal developmental delay
HP:0001252\tHypotonia
HP:0000505\tVisual impairment
"""

TRIO_SV_TSV = """AnnotSV_ID\tSV_chrom\tSV_start\tSV_end\tSV_length\tSV_type\tGene_name\tgnomAD_AF\tAnnotSV_ranking_score_class
SV_1\tchr2\t166010000\t166045000\t35000\tDEL\tSCN1A\t0.0000\t5
SV_2\tchr16\t8851000\t8862000\t11000\tDUP\tPMM2\t0.0002\t4
SV_3\tchr7\t14210000\t14230000\t20000\tDEL\tOR2A4\t0.0450\t2
"""

TRIO_RNA_TSV = """hgncSymbol\tzScore\tdeltaPsi\tpadjust
ABCA4\t-1.45\t-0.42\t0.0012
SCN1A\t-2.65\t-0.35\t0.0034
PMM2\t-2.31\t-0.12\t0.0110
CACNA1A\t0.42\t0.04\t0.6200
"""

TRIO_VEP_VCF = """##fileformat=VCFv4.2
##INFO=<ID=MQ,Number=1,Type=Float,Description="RMS Mapping Quality">
##INFO=<ID=FS,Number=1,Type=Float,Description="Phred-scaled p-value using Fisher's exact test to detect strand bias">
##INFO=<ID=SOR,Number=1,Type=Float,Description="Symmetric Odds Ratio of 2x2 contingency table to detect strand bias">
##INFO=<ID=EXOMISER_SCORE,Number=1,Type=Float,Description="Exomiser combined phenotype score">
##INFO=<ID=READ_END_BIAS,Number=0,Type=Flag,Description="Variant clusters within 5bp of read ends">
##INFO=<ID=CSQ,Number=.,Type=String,Description="Consequence annotations from Ensembl VEP. Format: Allele|Consequence|IMPACT|SYMBOL|Feature|MANE_SELECT|MANE_PLUS_CLINICAL|HGVSc|HGVSp|LoF|gnomAD41_AF_popmax|gnomAD_nhomalt|gnomAD_AC|REVEL|AlphaMissense|CADD_PHRED|SpliceAI_DS_max|GERP++_RS|PhyloP100way|LOEUF|pLI|CLIN_SIG|OMIM_INH">
##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">
##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Read Depth">
##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Genotype Quality">
##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allelic depths for ref and alt alleles">
#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tPROBAND_01\tMOTHER_01\tFATHER_01
chr2\t166001520\trs121917953\tG\tA\t990\tPASS\tMQ=60.0;FS=1.2;SOR=0.65;EXOMISER_SCORE=0.96;CSQ=A|missense_variant|MODERATE|SCN1A|ENST00000303395|NM_001165963.4|NM_001202435.2|c.5348C>T|p.Thr1783Met||0.00000|0|0|0.931|0.982|31.0|0.02|5.4|7.9|0.14|1.00|pathogenic|AD\tGT:DP:GQ:AD\t0/1:54:99:26,28\t0/0:48:99:48,0\t0/0:52:99:52,0
chr16\t8801420\trs28936415\tC\tT\t840\tPASS\tMQ=59.2;FS=2.1;SOR=0.71;EXOMISER_SCORE=0.89;CSQ=T|missense_variant|MODERATE|PMM2|ENST00000268261|NM_000303.3||c.422G>A|p.Arg141His||0.0041|1|312|0.884|0.941|29.4|0.01|5.1|6.8|0.48|0.12|pathogenic|AR\tGT:DP:GQ:AD\t0/1:62:99:31,31\t0/1:58:99:30,28\t0/0:60:99:60,0
chr16\t8809110\trs104894526\tG\tA\t810\tPASS\tMQ=58.8;FS=1.8;SOR=0.69;EXOMISER_SCORE=0.89;CSQ=A|missense_variant|MODERATE|PMM2|ENST00000268261|NM_000303.3||c.691G>A|p.Val231Met||0.0012|0|88|0.792|0.810|26.8|0.03|4.8|5.9|0.48|0.12|pathogenic|AR\tGT:DP:GQ:AD\t0/1:45:99:23,22\t0/0:50:99:50,0\t0/1:49:99:25,24
chr1\t94021540\t.\tC\tG\t650\tPASS\tMQ=57.4;FS=3.2;SOR=0.82;EXOMISER_SCORE=0.84;CSQ=G|intron_variant|MODIFIER|ABCA4|ENST00000370225|NM_000350.3||c.5196+1137G>C|||0.00015|0|4|.|.|14.2|0.44|3.1|3.8|0.55|0.02|uncertain_significance|AR\tGT:DP:GQ:AD\t0/1:44:95:22,22\t0/1:41:92:21,20\t0/0:39:90:39,0
chr1\t94041112\t.\tCT\tC\t720\tPASS\tMQ=58.1;FS=4.0;SOR=0.90;EXOMISER_SCORE=0.84;CSQ=-|frameshift_variant|HIGH|ABCA4|ENST00000370225|NM_000350.3||c.2894delA|p.Asn965fs|HC|0.00002|0|2|.|.|34.0|0.04|4.9|6.2|0.55|0.02|pathogenic|AR\tGT:DP:GQ:AD\t0/1:18:85:13,5\t0/0:40:95:40,0\t0/1:42:96:21,21
chrX\t25008112\t.\tC\tT\t910\tPASS\tMQ=59.0;FS=1.5;SOR=0.58;EXOMISER_SCORE=0.88;CSQ=T|stop_gained|HIGH|ARX|ENST00000379044|NM_139058.3||c.1117G>A|p.Gln373*|HC|0.00000|0|0|.|.|38.0|0.00|5.5|8.4|0.11|0.99|likely_pathogenic|XL\tGT:DP:GQ:AD\t1/1:38:99:1,37\t0/1:46:99:23,23\t0/0:44:99:44,0
chr5\t141220400\t.\tG\tA\t790\tPASS\tMQ=58.0;FS=2.2;SOR=0.75;EXOMISER_SCORE=0.76;CSQ=A|stop_gained|HIGH|PCDH12|ENST00000231484|NM_016580.4||c.2500C>T|p.Arg834*|HC|0.00000|0|0|.|.|36.0|0.00|4.2|5.1|0.24|0.95|uncertain_significance|AD\tGT:DP:GQ:AD\t0/1:42:99:21,21\t0/0:40:98:40,0\t0/0:43:98:43,0
chr19\t13210440\t.\tG\tT\t710\tPASS\tMQ=56.0;FS=4.5;SOR=0.95;EXOMISER_SCORE=0.81;CSQ=T|missense_variant|MODERATE|CACNA1A|ENST00000360228|NM_001127221.2||c.4055G>T|p.Arg1352Leu||0.00001|0|1|0.712|0.690|25.1|0.01|4.4|5.2|0.18|0.99||AD\tGT:DP:GQ:AD\t0/1:38:95:19,19\t0/0:45:99:42,3\t0/0:44:99:44,0
chr7\t5982100\t.\tA\tG\t420\tPASS\tMQ=48.0;FS=12.0;SOR=1.40;EXOMISER_SCORE=0.82;READ_END_BIAS;CSQ=G|missense_variant|MODERATE|PMS2|ENST00000265849|NM_000535.7||c.1882T>C|p.Tyr628His||0.00001|0|1|0.680|0.610|23.5|0.01|3.8|4.1|0.62|0.05||AR\tGT:DP:GQ:AD\t0/1:32:90:17,15\t0/0:35:92:35,0\t0/0:36:92:36,0
chr7\t5982103\t.\tC\tT\t410\tPASS\tMQ=47.0;FS=11.0;SOR=1.35;EXOMISER_SCORE=0.40;CSQ=T|synonymous_variant|LOW|PMS2|ENST00000265849|NM_000535.7||c.1885G>A|||0.00002|0|2|.|.|2.1|0.00|0.2|0.3|0.62|0.05||AR\tGT:DP:GQ:AD\t0/1:30:85:16,14\t0/0:34:88:34,0\t0/0:34:88:34,0
chr7\t5982105\t.\tG\tA\t405\tPASS\tMQ=46.5;FS=10.5;SOR=1.30;EXOMISER_SCORE=0.40;CSQ=A|synonymous_variant|LOW|PMS2|ENST00000265849|NM_000535.7||c.1887C>T|||0.00002|0|2|.|.|1.9|0.00|0.1|0.2|0.62|0.05||AR\tGT:DP:GQ:AD\t0/1:31:86:16,15\t0/0:33:88:33,0\t0/0:35:89:35,0
chr7\t5982108\t.\tT\tC\t408\tPASS\tMQ=47.2;FS=11.2;SOR=1.33;EXOMISER_SCORE=0.40;CSQ=C|synonymous_variant|LOW|PMS2|ENST00000265849|NM_000535.7||c.1890A>G|||0.00002|0|2|.|.|2.0|0.00|0.2|0.1|0.62|0.05||AR\tGT:DP:GQ:AD\t0/1:29:84:15,14\t0/0:32:87:32,0\t0/0:33:87:33,0
chr11\t66310200\trs771234\tA\tG\t520\tPASS\tMQ=58.0;FS=2.5;SOR=0.80;EXOMISER_SCORE=0.35;CSQ=G|missense_variant|MODERATE|ACTN3|ENST00000377433|NM_001104.4||c.1729C>T|||0.0420|1540|9800|0.220|0.190|11.2|0.00|0.8|0.5|0.88|0.00|benign|AR\tGT:DP:GQ:AD\t0/1:48:99:24,24\t0/1:45:99:22,23\t0/0:50:99:50,0
chr3\t48221000\t.\tC\tT\t120\tPASS\tMQ=31.0;FS=72.0;SOR=3.80;EXOMISER_SCORE=0.50;CSQ=T|missense_variant|MODERATE|SETD2|ENST00000409792|NM_014159.7||c.4412G>A|||0.00000|0|0|0.720|0.650|24.0|0.00|4.5|5.0|0.11|1.00||AD\tGT:DP:GQ:AD\t0/1:7:15:6,1\t0/0:35:90:35,0\t0/0:38:92:38,0
chr17\t43091200\t.\tG\tA\t680\tPASS\tMQ=59.1;FS=1.9;SOR=0.60;EXOMISER_SCORE=0.31;CSQ=A|missense_variant|MODERATE|BRCA1|ENST00000357654|NM_007294.4||c.3113C>T|||0.00001|0|1|0.180|0.140|9.5|0.00|0.4|0.6|0.71|0.01|likely_benign|AD\tGT:DP:GQ:AD\t0/1:52:99:26,26\t0/0:49:99:49,0\t0/0:51:99:51,0
chr9\t130445100\t.\tT\tC\t610\tPASS\tMQ=58.5;FS=2.0;SOR=0.72;EXOMISER_SCORE=0.28;CSQ=C|intron_variant|MODIFIER|TSC1|ENST00000298552|NM_000368.5||c.913+402A>G|||0.00000|0|0|.|.|3.2|0.01|0.1|0.2|0.15|0.99||AD\tGT:DP:GQ:AD\t0/1:45:99:22,23\t0/0:46:99:46,0\t0/0:45:99:45,0
"""

SINGLETON_HPO = """HP:0001638\tCardiomyopathy
HP:0001639\tHypertrophic cardiomyopathy
HP:0001657\tProlonged QT interval
"""

SINGLETON_RNA_TSV = """hgncSymbol\tzScore\tdeltaPsi\tpadjust
MYBPC3\t-2.45\t-0.38\t0.0041
TTN\t-2.80\t-0.10\t0.0085
"""

SINGLETON_ANNOVAR_VCF = """##fileformat=VCFv4.2
##INFO=<ID=MQ,Number=1,Type=Float,Description="RMS Mapping Quality">
##INFO=<ID=FS,Number=1,Type=Float,Description="Fisher Strand">
##INFO=<ID=SOR,Number=1,Type=Float,Description="Strand Odds Ratio">
##INFO=<ID=Func.refGene,Number=1,Type=String,Description="ANNOVAR functional region">
##INFO=<ID=Gene.refGene,Number=1,Type=String,Description="ANNOVAR gene symbol">
##INFO=<ID=ExonicFunc.refGene,Number=1,Type=String,Description="ANNOVAR exonic function">
##INFO=<ID=AAChange.refGene,Number=1,Type=String,Description="ANNOVAR amino acid change">
##INFO=<ID=MANE_SELECT,Number=1,Type=String,Description="MANE Select RefSeq transcript">
##INFO=<ID=AF_popmax,Number=1,Type=Float,Description="gnomAD v4.1 Popmax AF">
##INFO=<ID=nhomalt,Number=1,Type=Integer,Description="gnomAD homozygote count">
##INFO=<ID=AC_gnomAD,Number=1,Type=Integer,Description="gnomAD allele count">
##INFO=<ID=REVEL_score,Number=1,Type=Float,Description="REVEL score">
##INFO=<ID=AlphaMissense_score,Number=1,Type=Float,Description="AlphaMissense score">
##INFO=<ID=CADD_phred,Number=1,Type=Float,Description="CADD Phred">
##INFO=<ID=SpliceAI_DS_max,Number=1,Type=Float,Description="SpliceAI max delta score">
##INFO=<ID=GERP++_RS,Number=1,Type=Float,Description="GERP++ RS">
##INFO=<ID=phyloP100way_vertebrate,Number=1,Type=Float,Description="PhyloP 100way">
##INFO=<ID=LOEUF,Number=1,Type=Float,Description="gnomAD LOEUF">
##INFO=<ID=pLI,Number=1,Type=Float,Description="gnomAD pLI">
##INFO=<ID=LoF,Number=1,Type=String,Description="LOFTEE HC/LC">
##INFO=<ID=CLNSIG,Number=1,Type=String,Description="ClinVar significance">
##INFO=<ID=OMIM_INH,Number=1,Type=String,Description="OMIM inheritance">
##INFO=<ID=EXOMISER_SCORE,Number=1,Type=Float,Description="Exomiser score">
##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">
##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Read Depth">
##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Genotype Quality">
##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allelic depths">
#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tCARDIO_SINGLETON_01
chr14\t23428915\trs121913624\tC\tT\t980\tPASS\tMQ=60.0;FS=1.4;SOR=0.62;Func.refGene=exonic;Gene.refGene=MYH7;ExonicFunc.refGene=nonsynonymous_SNV;AAChange.refGene=MYH7:NM_000257.4:c.1208G>A:p.Arg403Gln;MANE_SELECT=NM_000257.4;AF_popmax=0.00001;nhomalt=0;AC_gnomAD=1;REVEL_score=0.945;AlphaMissense_score=0.971;CADD_phred=32.0;SpliceAI_DS_max=0.01;GERP++_RS=5.6;phyloP100way_vertebrate=8.1;LOEUF=0.22;pLI=0.98;CLNSIG=Pathogenic;OMIM_INH=AD;EXOMISER_SCORE=0.95\tGT:DP:GQ:AD\t0/1:68:99:33,35
chr2\t178590120\t.\tG\tA\t920\tPASS\tMQ=59.5;FS=2.0;SOR=0.70;Func.refGene=exonic;Gene.refGene=TTN;ExonicFunc.refGene=stopgain;AAChange.refGene=TTN:NM_001267550.2:c.64120C>T:p.Gln21374*;MANE_SELECT=NM_001267550.2;AF_popmax=0.00000;nhomalt=0;AC_gnomAD=0;CADD_phred=41.0;SpliceAI_DS_max=0.02;GERP++_RS=5.1;phyloP100way_vertebrate=7.4;LOEUF=0.31;pLI=0.92;LoF=HC;CLNSIG=Likely_pathogenic;OMIM_INH=AD;EXOMISER_SCORE=0.87\tGT:DP:GQ:AD\t0/1:52:99:27,25
chr11\t47335100\trs397515900\tC\tT\t780\tPASS\tMQ=58.9;FS=2.4;SOR=0.74;Func.refGene=intronic;Gene.refGene=MYBPC3;AAChange.refGene=MYBPC3:NM_000256.3:c.1224-52G>A;MANE_SELECT=NM_000256.3;AF_popmax=0.00045;nhomalt=0;AC_gnomAD=18;CADD_phred=18.2;SpliceAI_DS_max=0.48;GERP++_RS=3.4;phyloP100way_vertebrate=4.2;LOEUF=0.41;pLI=0.15;CLNSIG=Uncertain_significance;OMIM_INH=AD/AR;EXOMISER_SCORE=0.86\tGT:DP:GQ:AD\t0/1:48:99:24,24
chr11\t47342910\t.\tG\tA\t760\tPASS\tMQ=58.5;FS=2.1;SOR=0.72;Func.refGene=exonic;Gene.refGene=MYBPC3;ExonicFunc.refGene=nonsynonymous_SNV;AAChange.refGene=MYBPC3:NM_000256.3:c.1504C>T:p.Arg502Trp;MANE_SELECT=NM_000256.3;AF_popmax=0.00018;nhomalt=0;AC_gnomAD=9;REVEL_score=0.812;AlphaMissense_score=0.884;CADD_phred=28.0;SpliceAI_DS_max=0.01;GERP++_RS=4.9;phyloP100way_vertebrate=6.5;LOEUF=0.41;pLI=0.15;CLNSIG=Pathogenic;OMIM_INH=AD/AR;EXOMISER_SCORE=0.86\tGT:DP:GQ:AD\t0/1:41:99:21,20
chr3\t38589540\trs199473118\tC\tT\t840\tPASS\tMQ=59.2;FS=1.8;SOR=0.68;Func.refGene=exonic;Gene.refGene=SCN5A;ExonicFunc.refGene=nonsynonymous_SNV;AAChange.refGene=SCN5A:NM_000335.5:c.3340G>A:p.Asp1114Asn;MANE_SELECT=NM_000335.5;AF_popmax=0.00002;nhomalt=0;AC_gnomAD=2;REVEL_score=0.695;AlphaMissense_score=0.640;CADD_phred=24.2;SpliceAI_DS_max=0.00;GERP++_RS=4.3;phyloP100way_vertebrate=5.4;LOEUF=0.27;pLI=0.96;OMIM_INH=AD;EXOMISER_SCORE=0.82\tGT:DP:GQ:AD\t0/1:16:84:12,4
chr1\t156134200\t.\tA\tG\t690\tPASS\tMQ=57.8;FS=2.9;SOR=0.80;Func.refGene=exonic;Gene.refGene=LMNA;ExonicFunc.refGene=nonsynonymous_SNV;AAChange.refGene=LMNA:NM_170707.4:c.568A>G:p.Arg190Gly;MANE_SELECT=NM_170707.4;AF_popmax=0.00035;nhomalt=0;AC_gnomAD=14;REVEL_score=0.710;AlphaMissense_score=0.750;CADD_phred=25.5;SpliceAI_DS_max=0.00;GERP++_RS=4.6;phyloP100way_vertebrate=6.1;LOEUF=0.19;pLI=0.99;OMIM_INH=AD;EXOMISER_SCORE=0.79\tGT:DP:GQ:AD\t0/1:45:99:23,22
chr7\t117559590\trs75527207\tG\tA\t800\tPASS\tMQ=59.0;FS=1.5;SOR=0.60;Func.refGene=exonic;Gene.refGene=CFTR;ExonicFunc.refGene=nonsynonymous_SNV;AAChange.refGene=CFTR:NM_000492.4:c.1652G>A:p.Gly551Asp;MANE_SELECT=NM_000492.4;AF_popmax=0.0018;nhomalt=2;AC_gnomAD=140;REVEL_score=0.910;AlphaMissense_score=0.920;CADD_phred=29.0;SpliceAI_DS_max=0.02;GERP++_RS=5.2;phyloP100way_vertebrate=7.1;LOEUF=0.78;pLI=0.00;CLNSIG=Pathogenic;OMIM_INH=AR;EXOMISER_SCORE=0.45\tGT:DP:GQ:AD\t1/1:50:99:2,48
chr19\t44908684\trs429358\tT\tC\t900\tPASS\tMQ=60.0;FS=1.0;SOR=0.55;Func.refGene=exonic;Gene.refGene=APOE;ExonicFunc.refGene=nonsynonymous_SNV;MANE_SELECT=NM_000041.4;AF_popmax=0.1520;nhomalt=4200;AC_gnomAD=28000;REVEL_score=0.110;AlphaMissense_score=0.090;CADD_phred=8.0;LOEUF=0.91;pLI=0.00;CLNSIG=Benign;EXOMISER_SCORE=0.12\tGT:DP:GQ:AD\t0/1:70:99:36,34
chr6\t31269100\t.\tG\tT\t140\tPASS\tMQ=28.0;FS=88.0;SOR=4.2;Func.refGene=exonic;Gene.refGene=HLA-B;ExonicFunc.refGene=nonsynonymous_SNV;AF_popmax=0.00000;nhomalt=0;REVEL_score=0.750;CADD_phred=24.0;LOEUF=0.80\tGT:DP:GQ:AD\t0/1:8:14:7,1
"""

SOMATIC_HPO = """HP:0002664\tNeoplasm
HP:0003002\tBreast carcinoma
"""

SOMATIC_SV_TSV = """AnnotSV_ID\tSV_chrom\tSV_start\tSV_end\tSV_length\tSV_type\tGene_name\tgnomAD_AF\tAnnotSV_ranking_score_class
SV_ONC_1\tchr17\t43070000\t43115000\t45000\tDEL\tBRCA1\t0.0000\t5
"""

SOMATIC_ONCOLOGY_VCF = """##fileformat=VCFv4.2
##INFO=<ID=MQ,Number=1,Type=Float,Description="RMS Mapping Quality">
##INFO=<ID=FS,Number=1,Type=Float,Description="Fisher Strand">
##INFO=<ID=SOR,Number=1,Type=Float,Description="Strand Odds Ratio">
##INFO=<ID=SOMATIC,Number=0,Type=Flag,Description="Somatic tumor origin">
##INFO=<ID=ORIGIN,Number=1,Type=String,Description="Variant origin (Germline/Somatic)">
##INFO=<ID=TUMOR_VAF,Number=1,Type=Float,Description="Tumor VAF">
##INFO=<ID=NORMAL_VAF,Number=1,Type=Float,Description="Matched Normal VAF">
##INFO=<ID=ONCOKB_LEVEL,Number=1,Type=String,Description="OncoKB Evidence Level">
##INFO=<ID=AMP_TIER,Number=1,Type=String,Description="AMP/ASCO/CAP Tier">
##INFO=<ID=COSMIC,Number=1,Type=String,Description="COSMIC ID">
##INFO=<ID=HOTSPOT,Number=0,Type=Flag,Description="Recurrent somatic hotspot">
##INFO=<ID=PM1_DOMAIN,Number=1,Type=String,Description="ClinGen PM1 critical domain">
##INFO=<ID=PS1_SAME_AA,Number=0,Type=Flag,Description="Same amino acid change as known pathogenic">
##INFO=<ID=PM5_DIFF_AA,Number=0,Type=Flag,Description="Different missense at pathogenic residue">
##INFO=<ID=BIOMARKER,Number=1,Type=String,Description="Therapeutic biomarker annotation">
##INFO=<ID=TLOD,Number=1,Type=Float,Description="Mutect2 tumor log-odds somatic score">
##INFO=<ID=GERMQ,Number=1,Type=Float,Description="Mutect2 germline-risk phred score">
##INFO=<ID=F1R2_BIAS,Number=0,Type=Flag,Description="FFPE / 8-oxoG strand orientation artifact">
##INFO=<ID=PON,Number=0,Type=Flag,Description="Panel of Normals artifact">
##INFO=<ID=LOH,Number=0,Type=Flag,Description="Copy-number / copy-neutral loss of heterozygosity">
##INFO=<ID=EXOMISER_SCORE,Number=1,Type=Float,Description="Phenotype priority score">
##INFO=<ID=CSQ,Number=.,Type=String,Description="Consequence annotations from Ensembl VEP. Format: Allele|Consequence|IMPACT|SYMBOL|Feature|MANE_SELECT|MANE_PLUS_CLINICAL|HGVSc|HGVSp|LoF|gnomAD41_AF_popmax|gnomAD_nhomalt|gnomAD_AC|REVEL|AlphaMissense|CADD_PHRED|SpliceAI_DS_max|GERP++_RS|PhyloP100way|LOEUF|pLI|CLIN_SIG|OMIM_INH">
##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">
##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Read Depth">
##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Genotype Quality">
##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allelic depths">
#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tTUMOR_01\tNORMAL_01
chr7\t55191822\trs121434568\tT\tG\t990\tPASS\tMQ=60.0;FS=1.1;SOR=0.60;TLOD=82.4;GERMQ=65.0;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.34;NORMAL_VAF=0.00;ONCOKB_LEVEL=1;AMP_TIER=IA;COSMIC=COSV51765161;HOTSPOT;PM1_DOMAIN=Tyrosine_kinase_domain;BIOMARKER=Osimertinib/Erlotinib_FDA_Sensitizing;EXOMISER_SCORE=0.96;CSQ=G|missense_variant|MODERATE|EGFR|ENST00000275493|NM_005228.5||c.2573T>G|p.Leu858Arg||0.00000|0|0|0.942|0.991|33.0|0.00|5.2|7.8|0.18|0.99|pathogenic|AD\tGT:DP:GQ:AD\t0/1:180:99:119,61\t0/0:120:99:120,0
chr7\t140753336\trs113488022\tA\tT\t960\tPASS\tMQ=60.0;FS=1.4;SOR=0.62;TLOD=54.2;GERMQ=58.0;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.22;NORMAL_VAF=0.00;ONCOKB_LEVEL=1;AMP_TIER=IA;COSMIC=COSV56056643;HOTSPOT;PM1_DOMAIN=Kinase_activation_loop;BIOMARKER=Dabrafenib+Trametinib_FDA;EXOMISER_SCORE=0.94;CSQ=T|missense_variant|MODERATE|BRAF|ENST00000288602|NM_004333.6||c.1799T>A|p.Val600Glu||0.00000|0|0|0.951|0.988|32.0|0.01|5.4|8.1|0.12|1.00|pathogenic|AD\tGT:DP:GQ:AD\t0/1:160:99:125,35\t0/0:110:99:110,0
chr17\t43094464\trs80357906\tCAA\tC\t980\tPASS\tMQ=59.8;FS=1.5;SOR=0.65;ORIGIN=Germline;TUMOR_VAF=0.68;NORMAL_VAF=0.49;ONCOKB_LEVEL=1;AMP_TIER=IA;BIOMARKER=Olaparib/Talazoparib_Germline_BRCA_Biomarker;EXOMISER_SCORE=0.93;CSQ=-|frameshift_variant|HIGH|BRCA1|ENST00000357654|NM_007294.4||c.68_69del|p.Glu23Valfs*17|HC|0.00001|0|1|.|.|36.0|0.00|4.8|6.5|0.26|0.95|pathogenic|AD\tGT:DP:GQ:AD\t0/1:140:99:71,69\t0/1:115:99:59,56
chr3\t178952085\trs121913279\tA\tG\t890\tPASS\tMQ=59.2;FS=2.0;SOR=0.70;TLOD=31.0;GERMQ=48.0;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.14;NORMAL_VAF=0.00;ONCOKB_LEVEL=3A;AMP_TIER=IIC;COSMIC=COSV55873195;HOTSPOT;PM1_DOMAIN=PI3K_catalytic_domain;BIOMARKER=Alpelisib_Trial_Biomarker;EXOMISER_SCORE=0.88;CSQ=G|missense_variant|MODERATE|PIK3CA|ENST00000263967|NM_006218.4||c.3140A>G|p.His1047Arg||0.00000|0|0|0.885|0.940|29.5|0.00|5.1|7.2|0.21|0.99|pathogenic|AD\tGT:DP:GQ:AD\t0/1:150:99:129,21\t0/0:112:99:112,0
chr17\t7674220\trs28934576\tC\tT\t910\tPASS\tMQ=59.5;FS=1.8;SOR=0.68;TLOD=95.0;GERMQ=72.0;LOH;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.64;NORMAL_VAF=0.00;AMP_TIER=IID;COSMIC=COSV52661038;HOTSPOT;PM1_DOMAIN=TP53_DNA_binding_domain;PM5_DIFF_AA;EXOMISER_SCORE=0.87;CSQ=T|missense_variant|MODERATE|TP53|ENST00000269305|NM_000546.6||c.743G>A|p.Arg248Gln||0.00001|0|1|0.961|0.993|34.0|0.02|5.6|8.4|0.28|0.94|pathogenic|AD\tGT:DP:GQ:AD\t0/1:135:99:49,86\t0/0:108:99:108,0
chr3\t142450112\t.\tG\tA\t640\tPASS\tMQ=58.0;FS=2.6;SOR=0.75;TLOD=18.4;GERMQ=34.0;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.09;NORMAL_VAF=0.00;AMP_TIER=III;EXOMISER_SCORE=0.62;CSQ=A|missense_variant|MODERATE|ATR|ENST00000350721|NM_001184.4||c.4120C>T|p.Arg1374Cys||0.00002|0|2|0.510|0.480|21.0|0.00|3.9|4.4|0.25|0.97|uncertain_significance|AR\tGT:DP:GQ:AD\t0/1:110:95:100,10\t0/0:98:95:98,0
chr1\t11796321\trs1801133\tG\tA\t990\tPASS\tMQ=60.0;FS=1.0;SOR=0.52;ORIGIN=Germline;AMP_TIER=IV;EXOMISER_SCORE=0.10;CSQ=A|missense_variant|MODERATE|MTHFR|ENST00000376592|NM_005957.5||c.665C>T|p.Ala222Val||0.3120|9800|48000|0.120|0.080|14.0|0.00|1.2|1.5|0.89|0.00|benign|AR\tGT:DP:GQ:AD\t0/1:145:99:73,72\t0/1:118:99:60,58
chr12\t25245350\t.\tC\tT\t140\tPASS\tMQ=56.0;FS=2.2;SOR=0.70;TLOD=9.2;GERMQ=28.0;F1R2_BIAS;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.07;NORMAL_VAF=0.00;AMP_TIER=III;EXOMISER_SCORE=0.75;CSQ=T|missense_variant|MODERATE|KRAS|ENST00000256078|NM_004985.5||c.34G>A|p.Gly12Ser||0.00000|0|0|0.910|0.930|28.0|0.00|5.0|6.8|0.31|0.96||\tGT:DP:GQ:AD\t0/1:90:99:84,6\t0/0:80:99:80,0
"""

GERMLINE_WGS_VCF = """##fileformat=VCFv4.2
##INFO=<ID=MQ,Number=1,Type=Float,Description="RMS Mapping Quality">
##INFO=<ID=FS,Number=1,Type=Float,Description="Fisher Strand">
##INFO=<ID=SOR,Number=1,Type=Float,Description="Strand Odds Ratio">
##INFO=<ID=Gnocchi,Number=1,Type=Float,Description="gnomAD v4 non-coding constraint Z-score">
##INFO=<ID=GIAB_DIFFICULT,Number=0,Type=Flag,Description="GIAB low-complexity / segmental duplication region">
##INFO=<ID=EXOMISER_SCORE,Number=1,Type=Float,Description="Exomiser combined phenotype score">
##INFO=<ID=CSQ,Number=.,Type=String,Description="Consequence annotations from Ensembl VEP. Format: Allele|Consequence|IMPACT|SYMBOL|Feature|MANE_SELECT|MANE_PLUS_CLINICAL|HGVSc|HGVSp|LoF|gnomAD41_AF_popmax|gnomAD_nhomalt|gnomAD_AC|REVEL|AlphaMissense|CADD_PHRED|SpliceAI_DS_max|GERP++_RS|PhyloP100way|LOEUF|pLI|CLIN_SIG|OMIM_INH">
##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">
##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Read Depth">
##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Genotype Quality">
##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allelic depths">
#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tPROBAND_01\tMOTHER_01\tFATHER_01
chr2\t166001520\trs121917953\tG\tA\t990\tPASS\tMQ=60.0;FS=1.1;SOR=0.60;EXOMISER_SCORE=0.96;CSQ=A|missense_variant|MODERATE|SCN1A|ENST00000303395|NM_001165963.4|NM_001202435.2|c.5348C>T|p.Thr1783Met||0.00000|0|0|0.931|0.982|31.0|0.02|5.4|7.9|0.14|1.00|pathogenic|AD\tGT:DP:GQ:AD\t0/1:12:82:6,6\t0/0:28:95:28,0\t0/0:30:95:30,0
chr1\t94021540\t.\tC\tG\t650\tPASS\tMQ=57.4;FS=3.2;SOR=0.82;Gnocchi=3.8;EXOMISER_SCORE=0.84;CSQ=G|intron_variant|MODIFIER|ABCA4|ENST00000370225|NM_000350.3||c.5196+1137G>C|||0.00015|0|4|.|.|14.2|0.44|3.1|3.8|0.55|0.02|uncertain_significance|AR\tGT:DP:GQ:AD\t0/1:32:95:16,16\t0/1:30:92:15,15\t0/0:29:90:29,0
chr1\t94041112\t.\tCT\tC\t720\tPASS\tMQ=58.1;FS=4.0;SOR=0.90;EXOMISER_SCORE=0.84;CSQ=-|frameshift_variant|HIGH|ABCA4|ENST00000370225|NM_000350.3||c.2894delA|p.Asn965fs|HC|0.00002|0|2|.|.|34.0|0.04|4.9|6.2|0.55|0.02|pathogenic|AR\tGT:DP:GQ:AD\t0/1:28:92:14,14\t0/0:31:95:31,0\t0/1:30:94:15,15
chr10\t87863620\t.\tC\tT\t540\tPASS\tMQ=59.0;FS=1.8;SOR=0.70;Gnocchi=4.1;EXOMISER_SCORE=0.81;CSQ=T|5_prime_UTR_variant|MODIFIER|PTEN|ENST00000371953|NM_000314.8||c.-92C>T|||0.00000|0|0|.|.|19.5|0.12|4.5|5.6|0.18|0.99||AD\tGT:DP:GQ:AD\t0/1:30:96:15,15\t0/0:29:94:29,0\t0/0:32:95:32,0
chr7\t5982900\t.\tA\tG\t210\tPASS\tMQ=45.0;FS=8.0;SOR=1.20;GIAB_DIFFICULT;EXOMISER_SCORE=0.72;CSQ=G|missense_variant|MODERATE|PMS2|ENST00000265849|NM_000535.7||c.2110T>C|||0.00001|0|1|0.710|0.620|22.0|0.00|3.2|3.4|0.62|0.05||AR\tGT:DP:GQ:AD\t0/1:24:80:12,12\t0/0:25:85:25,0\t0/0:26:85:26,0
"""

SOMATIC_WGS_VCF = """##fileformat=VCFv4.2
##INFO=<ID=MQ,Number=1,Type=Float,Description="RMS Mapping Quality">
##INFO=<ID=FS,Number=1,Type=Float,Description="Fisher Strand">
##INFO=<ID=SOR,Number=1,Type=Float,Description="Strand Odds Ratio">
##INFO=<ID=TLOD,Number=1,Type=Float,Description="Mutect2 TLOD">
##INFO=<ID=GERMQ,Number=1,Type=Float,Description="Mutect2 GERMQ">
##INFO=<ID=SOMATIC,Number=0,Type=Flag,Description="Somatic tumor origin">
##INFO=<ID=ORIGIN,Number=1,Type=String,Description="Variant origin">
##INFO=<ID=TUMOR_VAF,Number=1,Type=Float,Description="Tumor VAF">
##INFO=<ID=NORMAL_VAF,Number=1,Type=Float,Description="Normal VAF">
##INFO=<ID=ONCOKB_LEVEL,Number=1,Type=String,Description="OncoKB Level">
##INFO=<ID=AMP_TIER,Number=1,Type=String,Description="AMP/ASCO/CAP Tier">
##INFO=<ID=COSMIC,Number=1,Type=String,Description="COSMIC ID">
##INFO=<ID=HOTSPOT,Number=0,Type=Flag,Description="Somatic hotspot">
##INFO=<ID=PM1_DOMAIN,Number=1,Type=String,Description="PM1 domain">
##INFO=<ID=LOH,Number=0,Type=Flag,Description="Two-hit LOH">
##INFO=<ID=PON,Number=0,Type=Flag,Description="Panel of Normals artifact">
##INFO=<ID=BIOMARKER,Number=1,Type=String,Description="Clinical biomarker">
##INFO=<ID=EXOMISER_SCORE,Number=1,Type=Float,Description="Priority score">
##INFO=<ID=CSQ,Number=.,Type=String,Description="Consequence annotations from Ensembl VEP. Format: Allele|Consequence|IMPACT|SYMBOL|Feature|MANE_SELECT|MANE_PLUS_CLINICAL|HGVSc|HGVSp|LoF|gnomAD41_AF_popmax|gnomAD_nhomalt|gnomAD_AC|REVEL|AlphaMissense|CADD_PHRED|SpliceAI_DS_max|GERP++_RS|PhyloP100way|LOEUF|pLI|CLIN_SIG|OMIM_INH">
##FORMAT=<ID=GT,Number=1,Type=String,Description="Genotype">
##FORMAT=<ID=DP,Number=1,Type=Integer,Description="Read Depth">
##FORMAT=<ID=GQ,Number=1,Type=Integer,Description="Genotype Quality">
##FORMAT=<ID=AD,Number=R,Type=Integer,Description="Allelic depths">
#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tTUMOR_WGS_01\tNORMAL_WGS_01
chr5\t1295113\t.\tG\tA\t880\tPASS\tMQ=59.5;FS=1.3;SOR=0.60;TLOD=38.5;GERMQ=44.0;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.38;NORMAL_VAF=0.00;ONCOKB_LEVEL=2;AMP_TIER=IB;COSMIC=COSM1716558;HOTSPOT;BIOMARKER=TERT_Promoter_c.-124C>T_Telomerase_Activation;EXOMISER_SCORE=0.92;CSQ=A|upstream_gene_variant|MODIFIER|TERT|ENST00000310581|NM_198253.3||c.-124C>T|||0.00000|0|0|.|.|17.5|0.00|3.1|3.8|0.32|0.90|pathogenic|AD\tGT:DP:GQ:AD\t0/1:68:99:42,26\t0/0:38:99:38,0
chr7\t140753336\trs113488022\tA\tT\t960\tPASS\tMQ=60.0;FS=1.4;SOR=0.62;TLOD=46.0;GERMQ=52.0;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.29;NORMAL_VAF=0.00;ONCOKB_LEVEL=1;AMP_TIER=IA;COSMIC=COSV56056643;HOTSPOT;PM1_DOMAIN=Kinase_activation_loop;BIOMARKER=Dabrafenib+Trametinib_FDA;EXOMISER_SCORE=0.95;CSQ=T|missense_variant|MODERATE|BRAF|ENST00000288602|NM_004333.6||c.1799T>A|p.Val600Glu||0.00000|0|0|0.951|0.988|32.0|0.01|5.4|8.1|0.12|1.00|pathogenic|AD\tGT:DP:GQ:AD\t0/1:74:99:53,21\t0/0:42:99:42,0
chr17\t7674220\trs28934576\tC\tT\t910\tPASS\tMQ=59.5;FS=1.8;SOR=0.68;TLOD=52.0;GERMQ=61.0;LOH;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.67;NORMAL_VAF=0.00;AMP_TIER=IID;COSMIC=COSV52661038;HOTSPOT;PM1_DOMAIN=TP53_DNA_binding_domain;EXOMISER_SCORE=0.88;CSQ=T|missense_variant|MODERATE|TP53|ENST00000269305|NM_000546.6||c.743G>A|p.Arg248Gln||0.00001|0|1|0.961|0.993|34.0|0.02|5.6|8.4|0.28|0.94|pathogenic|AD\tGT:DP:GQ:AD\t0/1:65:99:21,44\t0/0:40:99:40,0
chr2\t48027112\t.\tC\tT\t210\tPASS\tMQ=54.0;FS=2.5;SOR=0.80;TLOD=14.0;GERMQ=28.0;PON;SOMATIC;ORIGIN=Somatic;TUMOR_VAF=0.11;NORMAL_VAF=0.00;AMP_TIER=III;EXOMISER_SCORE=0.55;CSQ=T|missense_variant|MODERATE|MSH6|ENST00000234420|NM_000179.3||c.2600C>T|||0.00000|0|0|0.690|0.610|23.0|0.00|4.0|4.2|0.22|0.98||\tGT:DP:GQ:AD\t0/1:55:99:49,6\t0/0:36:99:36,0
"""

