decl n
decl sum
sum = 0
read n
L1:
%t1 = n > 0
ifFalse %t1 goto L2
%t2 = n > 2
ifFalse %t2 goto L3
%t3 = sum + n
sum = %t3
L3:
%t4 = n - 1
n = %t4
goto L1
L2:
write sum
